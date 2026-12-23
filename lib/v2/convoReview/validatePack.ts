import { findBrazilianLeak } from '@/lib/v2/text/portugueseGuards';
import { castRoleViolation, inferScenePlace } from './castRoles';
import {
  coreItemsByDay,
  itemDayById,
  knownTokensForWindow,
  stripPlaceholders,
  tokenizePt,
} from './lexicon';
import type {
  ConvoBeat,
  ConvoPack,
  ConvoPackValidationIssue,
  ConvoPackValidationResult,
} from './types';

/** Banned meta / quiz phrases. Bare «كمل» omitted — it false-positives inside «تكمل». */
/** Bare «جاوب» as quiz instruction — not «جاوبك» / «جاوبني» (he answered you). */
const NARRATION_BANNED =
  /ترجم|اختار|السؤال\s*\d|السؤال\s+من|اختر|ترجمها|قول الجملة|فرصة تانية|(?:^|[^\p{L}])جاوب(?:[^\p{L}]|$)|كمّل/u;

/** Narration must describe the moment, not language/grammar coaching. */
const NARRATION_LANGUAGE_META =
  /اربط|استخدم|(?:^|[^\p{L}])كلمة(?:[^\p{L}]|$)|الأداة|(?:^|[^\p{L}])جملة(?:[^\p{L}]|$)/u;

const LITERAL_NAME_RE =
  /\b(?:Omar|Maria|Ahmed|João|Joao|Ana|Pedro|Sara|Mohamed|Fatima)\b/;

/** Numbers taught from day 8 — before that, no digits / € / number words in lines. */
export const NUMBERS_INTRO_DAY = 8;

const NUMBER_WORD_RE =
  /\b(?:dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quinze|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|mil|euro|euros)\b/i;

const DIGIT_OR_EURO_RE = /\d|€|\bEUR\b/i;

function needsMainSceneTarget(meta: {
  role?: string;
  priority?: string;
}): boolean {
  if (meta.role === 'heard') return false;
  if (meta.role === 'said' || meta.role === 'produce') return true;
  return meta.priority === 'essential';
}

function prematureNumberHit(text: string): string | null {
  if (DIGIT_OR_EURO_RE.test(text)) {
    const m = text.match(DIGIT_OR_EURO_RE);
    return m?.[0] ?? 'digit/€';
  }
  const w = text.match(NUMBER_WORD_RE);
  return w ? w[0]! : null;
}

function isMainLearnerBeat(b: ConvoBeat): boolean {
  return (
    b.kind === 'reply' ||
    b.kind === 'act' ||
    b.kind === 'act_open' ||
    b.kind === 'follow_up'
  );
}

function issue(
  level: 'fatal' | 'warning',
  code: string,
  message: string,
  beat_id?: string,
): ConvoPackValidationIssue {
  return { level, code, message, beat_id };
}

function isLearnerBeat(b: ConvoBeat): boolean {
  return (
    (b.kind === 'reply' ||
      b.kind === 'act' ||
      b.kind === 'act_open' ||
      b.kind === 'follow_up') &&
    !b.optional
  );
}

function arabicWordCount(s: string): number {
  const words = s
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.length;
}

function foldEg(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Pack validator (21 §7.2). Pure — no DB.
 */
export function validateConvoReviewPack(
  pack: ConvoPack,
): ConvoPackValidationResult {
  const fatals: ConvoPackValidationIssue[] = [];
  const warnings: ConvoPackValidationIssue[] = [];
  const known = knownTokensForWindow(pack.window_days);
  const maxDay = Math.max(0, ...pack.window_days);
  const newestDay = pack.window_days[0] ?? maxDay;
  const items = coreItemsByDay(maxDay) ?? [];
  const byId = itemDayById(pack.window_days);

  const learnerBeats = pack.beats.filter(isLearnerBeat);

  if (learnerBeats.length < 10 || learnerBeats.length > 17) {
    fatals.push(
      issue(
        'fatal',
        'beat_count',
        `expected 10–17 core learner turns, got ${learnerBeats.length}`,
      ),
    );
  }
  if (pack.scenes.length < 2 || pack.scenes.length > 5) {
    fatals.push(
      issue(
        'fatal',
        'scene_count',
        `expected 2–5 scenes, got ${pack.scenes.length}`,
      ),
    );
  }

  const sceneIds = new Set(pack.scenes.map((s) => s.id));
  const scenesById = new Map(pack.scenes.map((s) => [s.id, s]));
  const beatsById = new Map(pack.beats.map((b) => [b.id, b]));
  const targetSaid = new Set<string>();
  /** Targets on main-scene turns only (not comebacks) — last chance / newest. */
  const mainSceneTargets = new Set<string>();
  const heardInLines = new Set<string>();
  const comebackTargets = new Set<string>();
  let hasActOpen = false;
  let prevActSameSpeaker = false;
  let lastActSpeaker: string | null = null;
  const lastChanceDay =
    pack.window_days[pack.window_days.length - 1] ?? newestDay;

  let windowTargetTurns = 0;
  let recycleOnlyTurns = 0;

  // Ordered main-scene learner beats per scene (for slot_continuation)
  const mainByScene = new Map<string, ConvoBeat[]>();
  for (const beat of pack.beats) {
    if (!isMainLearnerBeat(beat)) continue;
    const list = mainByScene.get(beat.scene) ?? [];
    list.push(beat);
    mainByScene.set(beat.scene, list);
  }

  for (const beat of pack.beats) {
    if (!sceneIds.has(beat.scene)) {
      fatals.push(
        issue(
          'fatal',
          'beat_outside_scene',
          `beat references missing scene «${beat.scene}»`,
          beat.id,
        ),
      );
    }

    const scene = scenesById.get(beat.scene);
    const place = scene ? inferScenePlace(scene) : 'other';
    const castErr = castRoleViolation(beat.speaker, place);
    if (castErr) {
      fatals.push(issue('fatal', 'cast_role', castErr, beat.id));
    }

    if (beat.accepted.length < 1 || beat.accepted.length > 5) {
      fatals.push(
        issue(
          'fatal',
          'accepted_count',
          `accepted must be 1–5, got ${beat.accepted.length}`,
          beat.id,
        ),
      );
    }

    for (const a of [...beat.accepted, ...(beat.accepted_f ?? [])]) {
      if (a.tl.includes('/')) {
        fatals.push(
          issue(
            'fatal',
            'slash_in_accepted',
            `accepted has "/": ${a.tl}`,
            beat.id,
          ),
        );
      }
      if (LITERAL_NAME_RE.test(a.tl) || /Chamo-me\s+(?!\{name\})\S+/i.test(a.tl)) {
        fatals.push(
          issue(
            'fatal',
            'literal_name',
            `accepted uses a literal name instead of {name}: ${a.tl}`,
            beat.id,
          ),
        );
      }
      const br = findBrazilianLeak(stripPlaceholders(a.tl));
      if (br) {
        fatals.push(
          issue(
            'fatal',
            'brazilian',
            `Brazilian form «${br}» in accepted`,
            beat.id,
          ),
        );
      }
      for (const tok of tokenizePt(stripPlaceholders(a.tl))) {
        if (!known.has(tok)) {
          fatals.push(
            issue(
              'fatal',
              'unknown_word',
              `unknown Portuguese word «${tok}» in accepted «${a.tl}»`,
              beat.id,
            ),
          );
        }
      }
    }

    if (beat.line_tl) {
      if (LITERAL_NAME_RE.test(beat.line_tl)) {
        fatals.push(
          issue(
            'fatal',
            'literal_name',
            `character line has a literal learner name: ${beat.line_tl}`,
            beat.id,
          ),
        );
      }
      const br = findBrazilianLeak(beat.line_tl);
      if (br) {
        fatals.push(
          issue(
            'fatal',
            'brazilian',
            `Brazilian form «${br}» in character line`,
            beat.id,
          ),
        );
      }
      for (const tok of tokenizePt(beat.line_tl)) {
        if (!known.has(tok)) {
          fatals.push(
            issue(
              'fatal',
              'unknown_word',
              `unknown Portuguese word «${tok}» in line «${beat.line_tl}»`,
              beat.id,
            ),
          );
        }
      }
      for (const it of items) {
        if (it.role !== 'heard' || !it.tl) continue;
        if (foldIncludes(beat.line_tl, it.tl)) {
          heardInLines.add(it.id);
        }
      }
    }

    const narrTrim = beat.narration_eg?.trim() ?? '';
    // §7.2: every act / act_open / comeback needs narration (a character line alone is not a moment).
    if (
      (beat.kind === 'act' ||
        beat.kind === 'act_open' ||
        beat.kind === 'comeback') &&
      !narrTrim
    ) {
      fatals.push(
        issue(
          'fatal',
          'act_needs_narration',
          `${beat.kind} needs narration_eg describing the moment`,
          beat.id,
        ),
      );
    }

    if (narrTrim) {
      if (NARRATION_BANNED.test(narrTrim) || NARRATION_LANGUAGE_META.test(narrTrim)) {
        fatals.push(
          issue(
            'fatal',
            'narration_banned',
            `narration banned phrase in «${narrTrim}»`,
            beat.id,
          ),
        );
      }
      const wc = arabicWordCount(narrTrim);
      // §7.2: short generic narration is banned. Short scene cues (time/place/need) OK.
      const SCENE_CUE =
        /الصبح|العصر|بالليل|الكافيه|المكتب|باب|الأسانسير|مانويل|إينيش|تياجو|كارلوس|جراسا|عطشان|برد|حر|الشغل|البيت|السلم|سوبر|كاشير|رف/u;
      if (wc < 4 && !SCENE_CUE.test(narrTrim)) {
        fatals.push(
          issue(
            'fatal',
            'narration_banned',
            `narration under 4 words: «${narrTrim}»`,
            beat.id,
          ),
        );
      }
      for (const a of beat.accepted) {
        const plain = stripPlaceholders(a.tl)
          .replace(/[!?.…]+$/g, '')
          .trim();
        if (plain.length >= 6 && narrTrim.includes(plain)) {
          fatals.push(
            issue(
              'fatal',
              'narration_leaks_answer',
              `narration contains accepted «${plain}»`,
              beat.id,
            ),
          );
        }
      }
    }

    if (!beat.hint_eg?.trim()) {
      fatals.push(
        issue('fatal', 'missing_hint', 'hint_eg is required', beat.id),
      );
    } else {
      for (const a of beat.accepted) {
        const plain = stripPlaceholders(a.tl)
          .replace(/[!?.…]+$/g, '')
          .trim();
        if (plain.length >= 8 && beat.hint_eg.includes(plain)) {
          warnings.push(
            issue(
              'warning',
              'hint_leaks_answer',
              `hint may contain accepted «${plain}»`,
              beat.id,
            ),
          );
        }
      }
      // Hint must not be (or be almost only) the target item's eg meaning
      for (const t of beat.targets) {
        const id = t.item_id || t.pattern_id;
        if (!id) continue;
        const meta = byId.get(id);
        const eg = meta?.eg?.trim();
        if (!eg) continue;
        const hintFold = foldEg(
          beat.hint_eg.replace(/[\u{1F300}-\u{1FAFF}]/gu, ''),
        );
        const egFold = foldEg(eg);
        if (!egFold) continue;
        const isEqual = hintFold === egFold;
        // "contains" only when the hint is little more than the eg (translation leak)
        const mostlyEg =
          egFold.length >= 2 &&
          hintFold.includes(egFold) &&
          hintFold.length <= egFold.length + 2;
        if (isEqual || mostlyEg) {
          fatals.push(
            issue(
              'fatal',
              'hint_gives_answer',
              `hint equals/contains item eg «${eg}» for ${id}`,
              beat.id,
            ),
          );
        }
      }
    }

    if (beat.kind === 'act_open') {
      hasActOpen = true;
      if (!beat.slot) {
        fatals.push(
          issue(
            'fatal',
            'act_open_slot',
            'act_open needs a slot name',
            beat.id,
          ),
        );
      }
      // Next main-scene beat must fit all slot values or declare requires.slot + slot_in.
      const sceneMains = mainByScene.get(beat.scene) ?? [];
      const idx = sceneMains.findIndex((b) => b.id === beat.id);
      const next = idx >= 0 ? sceneMains[idx + 1] : undefined;
      if (next) {
        const values = [
          ...new Set(
            [
              ...(beat.slot_values ?? []),
              ...beat.accepted.map((a) => a.slot_value).filter(Boolean),
            ].filter((v): v is string => Boolean(v)),
          ),
        ];
        if (values.length > 1) {
          const gated =
            next.requires?.slot &&
            Array.isArray(next.requires.slot_in) &&
            next.requires.slot_in.length > 0;
          if (!gated) {
            const nextHay = [
              next.narration_eg ?? '',
              next.line_tl ?? '',
              ...next.accepted.map((a) => a.tl),
            ]
              .join(' ')
              .toLowerCase();
            const foldVal = (v: string) =>
              v
                .normalize('NFD')
                .replace(/\p{M}/gu, '')
                .toLowerCase();
            const fruitish =
              /fruta|tomate|laranja|banana|batata|ma[cç][aã]|ovo|ovos|فاكهة|طماطم|موز|برتقال|بطاطس|بيض/;
            const nonFruitSlot =
              /arroz|p[aã]o|queijo|[aá]gua|caf[eé]|ch[aá]|sumo|torrada|bolo|leite/;
            const openHasNonFruit = values.some((v) =>
              nonFruitSlot.test(foldVal(v)),
            );
            const nextAssumesFruit = fruitish.test(nextHay);
            const nextAssumesDrink =
              /com leite|com a[cç][uú]car|leite\?|سكر|حليب/.test(nextHay);
            const openHasNonDrink = values.some((v) =>
              /gal[aã]o|torrada|bolo|pastel|sumo|p[aã]o|arroz|queijo|fruta/.test(
                foldVal(v),
              ),
            );
            if (
              (openHasNonFruit && nextAssumesFruit) ||
              (openHasNonDrink && nextAssumesDrink)
            ) {
              fatals.push(
                issue(
                  'fatal',
                  'slot_continuation',
                  `act_open offers [${values.join(', ')}] but next beat «${next.id}» assumes a subset without requires.slot_in`,
                  beat.id,
                ),
              );
            }
          }
        }
      }
    }

    const beatTargetIds: string[] = [];
    // Same item/pattern id once per beat — even across skills (listen+speak = fatal).
    const seenTargetIds = new Set<string>();
    for (const t of beat.targets) {
      const tid = t.item_id || t.pattern_id;
      if (t.item_id) {
        targetSaid.add(t.item_id);
        beatTargetIds.push(t.item_id);
        if (isMainLearnerBeat(beat)) mainSceneTargets.add(t.item_id);
      }
      if (t.pattern_id) {
        targetSaid.add(t.pattern_id);
        beatTargetIds.push(t.pattern_id);
        if (isMainLearnerBeat(beat)) mainSceneTargets.add(t.pattern_id);
      }
      if (tid) {
        if (seenTargetIds.has(tid)) {
          fatals.push(
            issue(
              'fatal',
              'covers_false',
              `duplicate target «${tid}» on beat (one skill only)`,
              beat.id,
            ),
          );
        }
        seenTargetIds.add(tid);
      }
    }

    // Numbers / prices only from NUMBERS_INTRO_DAY (digits and € kept in this check).
    if (maxDay < NUMBERS_INTRO_DAY) {
      const surfaces: string[] = [];
      if (beat.line_tl) surfaces.push(beat.line_tl);
      for (const a of beat.accepted) surfaces.push(a.tl);
      for (const s of surfaces) {
        const hit = prematureNumberHit(s);
        if (hit) {
          fatals.push(
            issue(
              'fatal',
              'premature_number',
              `number/price «${hit}» before day ${NUMBERS_INTRO_DAY} in «${s}»`,
              beat.id,
            ),
          );
          break;
        }
      }
    }

    // covers must be true: speaking/writing in accepted; listening in character line
    for (const t of beat.targets) {
      const tid = t.item_id || t.pattern_id;
      if (!tid) continue;
      if (tid.startsWith('pattern.')) continue; // patterns checked via act_open / usage
      const meta = byId.get(tid);
      const surface = meta?.tl?.trim();
      if (!surface) continue;
      if (t.skill === 'listening') {
        if (!beat.line_tl || !surfaceCoveredIn(beat.line_tl, surface, tid)) {
          fatals.push(
            issue(
              'fatal',
              'covers_false',
              `listening target «${tid}» («${surface}») not in character line`,
              beat.id,
            ),
          );
        }
      } else if (t.skill === 'speaking' || t.skill === 'writing') {
        const inAccepted = beat.accepted.some((a) =>
          surfaceCoveredIn(stripPlaceholders(a.tl), surface, tid),
        );
        if (!inAccepted) {
          fatals.push(
            issue(
              'fatal',
              'covers_false',
              `speaking target «${tid}» («${surface}») not in any accepted answer`,
              beat.id,
            ),
          );
        }
      }
    }

    // Slot branches: «Com leite?» / with_milk must declare requires.slot + slot_in (café|chá only)
    const milkBranch =
      /com leite\s*\?/i.test(beat.line_tl ?? '') ||
      beat.targets.some((t) => t.item_id === 'phrase.with_milk');
    if (milkBranch && beat.kind === 'reply') {
      const req = beat.requires;
      const okMilk =
        req?.slot === 'drink' &&
        Array.isArray(req.slot_in) &&
        req.slot_in.length > 0 &&
        req.slot_in.every((v) => !/gal[aã]o/i.test(v)) &&
        req.slot_in.some((v) => /café|chá|cha/i.test(v));
      if (!okMilk) {
        fatals.push(
          issue(
            'fatal',
            'requires_missing',
            '«Com leite?» / with_milk beat needs requires.slot=drink and slot_in café|chá (not galão)',
            beat.id,
          ),
        );
      }
    }

    // replies_to: if a said target has replies_to, the character line must involve that item
    if (beat.kind === 'reply' && beat.line_tl) {
      for (const tid of beatTargetIds) {
        const meta = byId.get(tid);
        if (!meta?.replies_to) continue;
        const promptItem = byId.get(meta.replies_to);
        const promptTl = promptItem?.tl;
        if (promptTl && !foldIncludes(beat.line_tl, promptTl)) {
          fatals.push(
            issue(
              'fatal',
              'replies_to_mismatch',
              `${tid} replies_to ${meta.replies_to} but line «${beat.line_tl}» does not match`,
              beat.id,
            ),
          );
        }
      }
      // Code coherence: a non-greeting question must not only accept time greetings
      if (
        /\?/.test(beat.line_tl) &&
        !/tudo bem|como está|como se chama|bom dia|boa tarde|boa noite/i.test(
          beat.line_tl,
        ) &&
        beat.accepted.length > 0 &&
        beat.accepted.every((a) =>
          /^(olá!?|bom dia|boa tarde|boa noite)\b/i.test(a.tl.trim()),
        )
      ) {
        fatals.push(
          issue(
            'fatal',
            'coherence',
            `accepted answers are not a natural reply to «${beat.line_tl}»`,
            beat.id,
          ),
        );
      }
    }

    if (isLearnerBeat(beat) && beatTargetIds.length) {
      const days = beatTargetIds
        .map((id) => byId.get(id))
        .filter(Boolean) as Array<{ recycle: boolean }>;
      if (days.length) {
        if (days.some((d) => !d.recycle)) windowTargetTurns += 1;
        else recycleOnlyTurns += 1;
      }
    }

    if (beat.kind === 'comeback') {
      for (const t of beat.targets) {
        if (t.item_id) comebackTargets.add(t.item_id);
        if (t.pattern_id) comebackTargets.add(t.pattern_id);
      }
      const narr = beat.narration_eg?.trim() ?? '';
      const hasNarration =
        narr.length > 0 &&
        arabicWordCount(narr) >= 4 &&
        !NARRATION_BANNED.test(narr);
      // Character line preferred; act-style comeback OK if narration is a real moment
      const hasCharacter = Boolean(beat.speaker || beat.line_tl);
      if (!hasNarration) {
        fatals.push(
          issue(
            'fatal',
            'comeback_not_moment',
            'comeback must be a scene moment with real narration (not «فرصة تانية»)',
            beat.id,
          ),
        );
      } else if (!hasCharacter && arabicWordCount(narr) < 4) {
        fatals.push(
          issue(
            'fatal',
            'comeback_not_moment',
            'comeback must be a scene moment with narration + a character',
            beat.id,
          ),
        );
      }
    }

    if (beat.kind === 'act' || beat.kind === 'act_open') {
      const sp = beat.speaker ?? null;
      if (
        sp &&
        prevActSameSpeaker &&
        lastActSpeaker === sp &&
        !beat.line_tl
      ) {
        fatals.push(
          issue(
            'fatal',
            'double_act',
            'two act turns in a row with the same person and no character line',
            beat.id,
          ),
        );
      }
      prevActSameSpeaker = Boolean(sp);
      lastActSpeaker = sp;
    } else if (beat.line_tl) {
      prevActSameSpeaker = false;
      lastActSpeaker = null;
    } else {
      prevActSameSpeaker = false;
      lastActSpeaker = null;
    }
  }

  // Window content: ≥70% of learner turns target window-day items; recycle ≤3
  const scoredTurns = windowTargetTurns + recycleOnlyTurns;
  if (scoredTurns > 0) {
    const ratio = windowTargetTurns / scoredTurns;
    if (ratio < 0.7) {
      fatals.push(
        issue(
          'fatal',
          'window_content',
          `only ${Math.round(ratio * 100)}% of learner turns target window-day items (need ≥70%; window=${windowTargetTurns} recycle=${recycleOnlyTurns})`,
        ),
      );
    }
  }
  if (recycleOnlyTurns > 3) {
    fatals.push(
      issue(
        'fatal',
        'window_content',
        `too many recycle-only turns (${recycleOnlyTurns}; max 3)`,
      ),
    );
  }

  // Newest lesson (position-1): every essential/said/produce has a MAIN-scene turn
  for (const it of items) {
    const meta = byId.get(it.id);
    if (!meta || meta.day !== newestDay || meta.recycle) continue;
    if (!needsMainSceneTarget({ role: it.role ?? meta.role, priority: it.priority ?? meta.priority })) {
      continue;
    }
    if (!mainSceneTargets.has(it.id)) {
      fatals.push(
        issue(
          'fatal',
          'missing_newest_target',
          `newest-day item «${it.id}» has no main-scene learner turn`,
        ),
      );
    }
  }

  // Position-3 last chance + other window days: essential/said/produce need MAIN-scene
  const windowDaySet = new Set(pack.window_days);
  for (const it of items) {
    const meta = byId.get(it.id);
    if (!meta || meta.recycle || !windowDaySet.has(meta.day)) continue;
    if (meta.day === newestDay) continue; // already checked
    if (!needsMainSceneTarget({ role: it.role ?? meta.role, priority: it.priority ?? meta.priority })) {
      continue;
    }
    if (mainSceneTargets.has(it.id)) continue;
    if (meta.day === lastChanceDay) {
      fatals.push(
        issue(
          'fatal',
          'missing_last_chance',
          `last-chance day item «${it.id}» has no main-scene learner turn`,
        ),
      );
    } else {
      fatals.push(
        issue(
          'fatal',
          'missing_said_target',
          `window-day item «${it.id}» has no main-scene learner turn`,
        ),
      );
    }
  }

  for (const it of items) {
    const meta = byId.get(it.id);
    // Only require said coverage for items introduced on the window days
    if (
      (it.role === 'said' || it.role === 'produce') &&
      it.priority === 'essential' &&
      meta &&
      !meta.recycle
    ) {
      if (!targetSaid.has(it.id)) {
        fatals.push(
          issue(
            'fatal',
            'missing_said_target',
            `core item «${it.id}» (said) is never a learner target`,
          ),
        );
      }
    }
    if (it.role === 'heard' && meta && !meta.recycle) {
      if (!heardInLines.has(it.id)) {
        fatals.push(
          issue(
            'fatal',
            'missing_heard',
            `heard item «${it.id}» never appears in a character line`,
          ),
        );
      }
    }
    if (it.priority === 'essential' && meta && !meta.recycle) {
      const hasComeback =
        comebackTargets.has(it.id) || Boolean(pack.comebacks?.[it.id]);
      if (!hasComeback) {
        warnings.push(
          issue(
            'warning',
            'missing_comeback',
            `essential «${it.id}» has no comeback beat`,
          ),
        );
      }
    }
  }

  const needsActOpen =
    pack.window_days.some((d) => d >= 3) &&
    items.some((it) => it.id === 'pattern.queria_um_uma');
  if (needsActOpen && !hasActOpen) {
    fatals.push(
      issue(
        'fatal',
        'missing_act_open',
        'window has pattern.queria_um_uma but pack has no act_open with a slot',
      ),
    );
  }

  // comebacks map must only point at kind:comeback beats
  for (const [itemId, beatId] of Object.entries(pack.comebacks ?? {})) {
    const cb = beatsById.get(beatId);
    if (!cb) {
      fatals.push(
        issue(
          'fatal',
          'comeback_map',
          `comebacks[${itemId}] → missing beat «${beatId}»`,
        ),
      );
    } else if (cb.kind !== 'comeback') {
      fatals.push(
        issue(
          'fatal',
          'comeback_map',
          `comebacks[${itemId}] → «${beatId}» is kind=${cb.kind}, not comeback`,
          beatId,
        ),
      );
    }
  }

  return {
    ok: fatals.length === 0,
    fatals,
    warnings,
  };
}

function foldIncludes(hay: string, needle: string): boolean {
  const h = tokenizePt(hay).join(' ');
  const n = tokenizePt(needle).join(' ');
  if (!n) return false;
  return h.includes(n);
}

const STOP_TOKENS = new Set([
  'o',
  'a',
  'os',
  'as',
  'um',
  'uma',
  'uns',
  'umas',
  'de',
  'do',
  'da',
  'dos',
  'das',
  'e',
  'por',
  'favor',
  'se',
  'faz',
]);

/** Content tokens from an item surface (drop articles / tiny words). */
function contentTokens(surface: string): string[] {
  return tokenizePt(
    surface
      .replace(/\{[^}]+\}/g, ' ')
      .replace(/\b(?:Omar|Maria|Ahmed)\b/gi, ' '),
  ).filter((t) => t.length > 1 && !STOP_TOKENS.has(t));
}

/**
 * True when the item surface is covered by hay (accepted or line).
 * Uses content-token overlap; verb ids also allow a 4-char stem match (voltar→volto).
 */
function surfaceCoveredIn(
  hay: string,
  surface: string,
  itemId?: string,
): boolean {
  if (foldIncludes(hay, surface)) return true;
  const needles = contentTokens(surface);
  if (!needles.length) return foldIncludes(hay, surface);
  const hayToks = tokenizePt(hay);
  const hayJoined = hayToks.join(' ');
  // All content tokens present, or for multi-word phrases a majority
  const hits = needles.filter(
    (n) =>
      hayJoined.includes(n) ||
      hayToks.some((h) => h.includes(n) || n.includes(h)),
  );
  // verb.voltar ↔ volto / volta (stem before single-token early exit)
  if (itemId?.startsWith('verb.') && needles[0]) {
    const stem = needles[0].slice(0, Math.min(4, needles[0].length));
    if (stem.length >= 3 && hayToks.some((h) => h.startsWith(stem))) return true;
  }
  if (needles.length === 1) return hits.length === 1;
  if (hits.length >= Math.ceil(needles.length * 0.6)) return true;
  return false;
}
