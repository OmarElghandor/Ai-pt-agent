/**
 * Read-only stored-story vs day-spec audit.
 * Usage:
 *   npm run check:stories
 *   npm run check:stories -- 8 9
 * Never generates, never calls a model, never writes to the DB.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnv(name: string) {
  const p = resolve(process.cwd(), name);
  if (!existsSync(p)) return;
  for (const raw of readFileSync(p, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    if (!k || process.env[k] !== undefined) continue;
    let v = line.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    process.env[k] = v;
  }
}

loadEnv('.env.local');
loadEnv('.env');

function parseDays(argv: string[]): number[] | null {
  const nums = argv
    .map((a) => Number(a))
    .filter((n) => Number.isInteger(n) && n > 0);
  return nums.length ? nums : null;
}

function tlWordCount(tl: string): number {
  return tl.trim().split(/\s+/).filter(Boolean).length;
}

function arCharLen(ar: string | undefined | null): number {
  return (ar ?? '').replace(/\s+/g, '').length;
}

/** Detect a number-range rule in prompt_notes.story. */
function storyNoteHasNumberRange(note: string | undefined): boolean {
  if (!note?.trim()) return false;
  return (
    /\b\d+\s*(?:to|–|-|—|até|ate)\s*\d+\b/i.test(note) ||
    /\b(?:from|up to|until|prices? from|numbers? (?:only )?up to)\s*\d+/i.test(
      note,
    ) ||
    /\b\d+\s*(?:to|–|-)\s*\d+\s*euros?\b/i.test(note)
  );
}

async function main() {
  const { mongoConfigured, connectMongo } = await import('../../lib/mongo');
  if (!mongoConfigured()) {
    console.error('MongoDB not configured (set MONGODB_URI)');
    process.exit(1);
  }
  await connectMongo();

  const { getDaySpec, listDaySpecs } = await import(
    '../../lib/v2/generation/lesson/daySpec'
  );
  const { getLatestStoryByDay } = await import(
    '../../lib/v2/generation/lesson/storySave'
  );
  const {
    lineCoversItem,
    learnerLineIndexes,
    scanStoryExtras,
  } = await import('../../lib/v2/generation/lesson/storyChecks');
  const { buildStoryAllowedVocab, storySetValueEntries } = await import(
    '../../lib/v2/generation/lesson/storyAllowed'
  );
  const { normToken, tokenizeRaw } = await import(
    '../../lib/v2/generation/lesson/storyTokens'
  );
  const { V2StoryModel } = await import('../../lib/v2/mongo/models');

  const lang = 'pt-PT';
  const wanted = parseDays(process.argv.slice(2));

  const allSpecs = listDaySpecs(lang);
  const { functionWordSets } = await import(
    '../../lib/v2/generation/lesson/functionWords'
  );
  const fw = functionWordSets(lang);

  const teachDayById = new Map<string, number>();
  const teachDayBySurface = new Map<string, number>();
  for (const spec of allSpecs) {
    for (const item of spec.items) {
      if (!teachDayById.has(item.id)) teachDayById.set(item.id, spec.day);
      const surfaces = [item.tl, item.tl_f, item.plural_tl].filter(
        (s): s is string => typeof s === 'string' && Boolean(s.trim()),
      );
      for (const v of item.values ?? []) {
        if (v.tl) surfaces.push(v.tl);
        if (v.tl_f) surfaces.push(v.tl_f);
      }
      for (const s of surfaces) {
        for (const raw of tokenizeRaw(s)) {
          const n = normToken(raw);
          if (!n || n.length < 2) continue;
          if (fw.tokens.has(n)) continue;
          const prev = teachDayBySurface.get(n);
          if (prev == null || spec.day < prev) {
            teachDayBySurface.set(n, spec.day);
          }
        }
      }
    }
  }

  let days: number[];
  if (wanted) {
    days = wanted;
  } else {
    const rows = await V2StoryModel()
      .aggregate<{ day: number }>([
        { $match: { target_lang: lang } },
        { $group: { _id: '$day' } },
        { $project: { _id: 0, day: '$_id' } },
        { $sort: { day: 1 } },
      ])
      .exec();
    days = rows.map((r) => r.day).filter((d) => Number.isInteger(d) && d > 0);
  }

  if (!days.length) {
    console.log(wanted ? 'No stored stories for those days.' : 'No stored stories.');
    process.exit(0);
  }

  type IssueKind =
    | 'cast'
    | 'must_cover_missing'
    | 'core_unused'
    | 'later_day_word'
    | 'extras'
    | 'ar_empty_or_short'
    | 'learner_lines'
    | 'line_count'
    | 'common_mistakes_wrong'
    | 'number_range'
    | 'no_story'
    | 'no_spec';

  const byKind = new Map<IssueKind, number[]>();
  const mark = (kind: IssueKind, day: number) => {
    const list = byKind.get(kind) ?? [];
    list.push(day);
    byKind.set(kind, list);
  };

  let okCount = 0;
  let issueDayCount = 0;

  for (const day of days) {
    const issues: string[] = [];
    const dayIssueKinds = new Set<IssueKind>();
    const markDay = (kind: IssueKind) => {
      dayIssueKinds.add(kind);
      mark(kind, day);
    };
    let spec;
    try {
      spec = getDaySpec(lang, day);
    } catch (e) {
      console.log(
        `day ${day}: no day file (${e instanceof Error ? e.message : e})`,
      );
      markDay('no_spec');
      issueDayCount += 1;
      continue;
    }

    const story = await getLatestStoryByDay({ day, targetLang: lang });
    if (!story) {
      console.log(`day ${day}: no stored story`);
      markDay('no_story');
      issueDayCount += 1;
      continue;
    }

    const coreItems = spec.items.map((i) => ({
      id: i.id,
      kind: i.kind,
      tl: i.tl,
      eg: i.eg,
      priority: i.priority,
      variant_group: i.variant_group,
      plural_tl: i.plural_tl,
      values: i.values,
      set_type: i.set_type,
      present: i.present,
      pattern_kind: i.pattern_kind,
      common_mistakes: i.common_mistakes,
    }));

    // Cast
    const specCast = (spec.story?.cast ?? []).map((c) => c.toLowerCase());
    const storyCast = story.cast.map((c) => c.id.toLowerCase());
    const castOk =
      specCast.length >= 2 &&
      storyCast.includes('learner') &&
      storyCast.includes(specCast[1]!);
    if (!castOk) {
      issues.push(
        `cast: story=[${storyCast.join(',')}] spec=[${specCast.join(',')}]`,
      );
      markDay('cast');
    } else {
      issues.push(`cast: ok learner + ${specCast[1]}`);
    }

    // must_cover
    const itemsById = new Map(
      coreItems.map((c) => [
        c.id,
        {
          type: c.kind === 'set' ? 'set' : c.kind,
          id: c.id,
          tl: c.tl,
          ar: c.eg,
          ...(c.kind === 'set'
            ? {
                set_type: c.set_type,
                present: c.present,
                values: c.values,
              }
            : {}),
        } as import('../../lib/v2/content/items').Item,
      ]),
    );
    const missingCover: string[] = [];
    for (const id of spec.story?.must_cover ?? []) {
      const core = coreItems.find((c) => c.id === id);
      if (!core) {
        missingCover.push(id);
        continue;
      }
      const hit = story.lines.some((line) =>
        lineCoversItem(line, core as never, itemsById, coreItems as never),
      );
      if (!hit) missingCover.push(id);
    }
    if (missingCover.length) {
      issues.push(`must_cover missing: ${missingCover.join(', ')}`);
      markDay('must_cover_missing');
    } else {
      issues.push(
        `must_cover: all ${(spec.story?.must_cover ?? []).length} covered`,
      );
    }

    // Today's core/set words used vs unused
    const usedSurfaces = new Set<string>();
    for (const line of story.lines) {
      for (const t of tokenizeRaw(line.tl)) {
        const n = normToken(t);
        if (n) usedSurfaces.add(n);
      }
      for (const id of line.ids ?? []) usedSurfaces.add(id.toLowerCase());
    }
    const todayWords: Array<{ id: string; surfaces: string[] }> = [];
    for (const c of coreItems) {
      if (c.kind === 'word') {
        todayWords.push({
          id: c.id,
          surfaces: [c.tl, c.plural_tl].filter(Boolean) as string[],
        });
      }
      if (c.kind === 'set') {
        for (const entry of storySetValueEntries(c as never)) {
          todayWords.push({
            id: entry.id,
            surfaces: [entry.tl, entry.tl_f].filter(Boolean) as string[],
          });
        }
      }
    }
    const usedIds: string[] = [];
    const unusedIds: string[] = [];
    for (const w of todayWords) {
      const hit =
        usedSurfaces.has(w.id.toLowerCase()) ||
        w.surfaces.some((s) => usedSurfaces.has(normToken(s)));
      if (hit) usedIds.push(w.id);
      else unusedIds.push(w.id);
    }
    issues.push(
      `today words used: ${usedIds.length}/${todayWords.length}` +
        (unusedIds.length
          ? ` (unused: ${unusedIds.slice(0, 12).join(', ')}${unusedIds.length > 12 ? ', …' : ''})`
          : ''),
    );
    // Words are optional in stories — only flag when none of today's words/set values appear.
    if (todayWords.length > 0 && usedIds.length === 0) {
      markDay('core_unused');
    }

    // Words / ids from a later day (skip function words)
    const later: string[] = [];
    for (const line of story.lines) {
      for (const id of line.ids ?? []) {
        const teach = teachDayById.get(id);
        if (teach != null && teach > day) later.push(`${id}@day${teach}`);
      }
      for (const t of tokenizeRaw(line.tl)) {
        const n = normToken(t);
        if (!n || n.length < 2 || fw.tokens.has(n)) continue;
        const teach = teachDayBySurface.get(n);
        if (teach != null && teach > day) later.push(`${n}@day${teach}`);
      }
    }
    const laterUniq = [...new Set(later)];
    if (laterUniq.length) {
      issues.push(
        `later-day words: ${laterUniq.slice(0, 15).join(', ')}${laterUniq.length > 15 ? ', …' : ''}`,
      );
      markDay('later_day_word');
    } else {
      issues.push('later-day words: none');
    }

    // extras %
    const allowedTokens = buildStoryAllowedVocab({
      day,
      coreItems: coreItems as never,
      recycleIds: spec.recycle_ids ?? [],
      items: [...itemsById.values()],
    });
    const extras = scanStoryExtras({
      lines: story.lines,
      allowedTokens,
      castNames: new Set(
        story.cast.flatMap((c) =>
          tokenizeRaw(c.name).map(normToken).filter(Boolean),
        ),
      ),
      lang,
    });
    const extrasPct = Math.round(extras.extraPercent * 100);
    issues.push(
      `extras: ${extrasPct}%` +
        (extras.extraTokens.length
          ? ` (${extras.extraTokens.slice(0, 10).join(', ')}${extras.extraTokens.length > 10 ? ', …' : ''})`
          : ''),
    );
    if (extras.extraPercent > 0.15) markDay('extras');

    // empty / short ar
    const badAr: string[] = [];
    for (const [i, line] of story.lines.entries()) {
      const ar = line.ar ?? '';
      const wc = tlWordCount(line.tl);
      const al = arCharLen(ar);
      if (!ar.trim()) badAr.push(`L${i}:empty`);
      else if (wc > 0 && al < wc / 3) badAr.push(`L${i}:short(${al}<${wc}/3)`);
    }
    if (badAr.length) {
      issues.push(`ar empty/short: ${badAr.join(', ')}`);
      markDay('ar_empty_or_short');
    } else {
      issues.push('ar: ok');
    }

    // learner lines + line count
    const learnerN = learnerLineIndexes(story).length;
    const lineN = story.lines.length;
    issues.push(`learner lines: ${learnerN}; line count: ${lineN}`);
    if (!story.is_weekly && (learnerN < 2 || learnerN > 4)) {
      markDay('learner_lines');
    }
    if (!story.is_weekly && (lineN < 6 || lineN > 12)) {
      markDay('line_count');
    }
    if (story.is_weekly && (lineN < 12 || lineN > 20)) {
      markDay('line_count');
    }

    // common_mistakes.wrong
    const wrongHits: string[] = [];
    for (const c of coreItems) {
      for (const m of c.common_mistakes ?? []) {
        if (!m.wrong?.trim()) continue;
        const needle = normToken(m.wrong);
        for (const [i, line] of story.lines.entries()) {
          if (normToken(line.tl).includes(needle)) {
            wrongHits.push(`L${i}:${m.wrong}`);
          }
        }
      }
    }
    if (wrongHits.length) {
      issues.push(`common_mistakes.wrong: ${wrongHits.join(', ')}`);
      markDay('common_mistakes_wrong');
    } else {
      issues.push('common_mistakes.wrong: none');
    }

    // number range from prompt_notes.story
    if (storyNoteHasNumberRange(spec.prompt_notes?.story)) {
      const allowedNums = new Set<string>();
      for (const s of allSpecs) {
        if (s.day > day) continue;
        for (const item of s.items) {
          if (item.kind !== 'set' || item.set_type !== 'number') continue;
          for (const v of item.values ?? []) {
            if (v.tl) allowedNums.add(normToken(v.tl));
            if (v.tl_f) allowedNums.add(normToken(v.tl_f));
          }
        }
      }
      // Full number lexicon from all days (to know what counts as a number word)
      const lexicon = new Set<string>();
      for (const s of allSpecs) {
        for (const item of s.items) {
          if (item.kind !== 'set' || item.set_type !== 'number') continue;
          for (const v of item.values ?? []) {
            if (v.tl) lexicon.add(normToken(v.tl));
            if (v.tl_f) lexicon.add(normToken(v.tl_f));
          }
        }
      }
      const outside: string[] = [];
      for (const line of story.lines) {
        for (const t of tokenizeRaw(line.tl)) {
          const n = normToken(t);
          if (!n || !lexicon.has(n)) continue;
          if (!allowedNums.has(n)) outside.push(n);
        }
      }
      const outsideUniq = [...new Set(outside)];
      if (outsideUniq.length) {
        issues.push(
          `number_range: outside allowed sets: ${outsideUniq.join(', ')}`,
        );
        markDay('number_range');
      } else {
        issues.push('number_range: ok');
      }
    }

    const dayHasIssue = dayIssueKinds.size > 0;
    if (dayHasIssue) {
      issueDayCount += 1;
      console.log(`day ${day}: ISSUES`);
    } else {
      okCount += 1;
      console.log(`day ${day}: ok`);
    }
    for (const line of issues) {
      console.log(`  ${line}`);
    }
  }

  console.log('\n--- summary ---');
  console.log(`days ok: ${okCount}`);
  console.log(`days with issues: ${issueDayCount}`);
  for (const [kind, list] of [...byKind.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const uniq = [...new Set(list)].sort((a, b) => a - b);
    console.log(`  ${kind}: ${uniq.length} day(s) — ${uniq.join(', ')}`);
  }

  if (issueDayCount > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
