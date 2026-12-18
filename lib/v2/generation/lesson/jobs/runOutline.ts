import { z } from 'zod';
import { modeForPreset, PresetSchema } from '@/lib/v2/content/page';
import type { LessonBrief } from '../brief';
import type { KnownIdTl } from '../hash';
import type { StoryHandoff } from '../handoffs';
import { getDaySpec, appendPromptNote } from '../daySpec';
import { buildOutlineSystemPrompt } from '../prompts';
import type { OutlineResult } from '../stages/types';
import { validateOutline } from '../stages/outline';
import {
  fatal,
  fix,
  formatRetryHints,
  warning,
  type TierIssue,
} from '../tiers';
import { fillEmptyDetailAssumes } from '../pageAllow';
import { orderFlowContent } from '@/lib/v2/vocabFlow/orderItems';
import { callJobTool } from './call';

/** Slim outline tool — code fills page_id + mode. */
export const OutlineToolSchema = z.object({
  pages: z
    .array(
      z.object({
        index: z.number().int().nonnegative(),
        preset: PresetSchema,
        title_eg: z.string().min(1),
        introduces: z.array(z.string()).default([]),
        purpose_eg: z.string().min(1),
      }),
    )
    .min(1),
});

function truncateWords(s: string, max: number): { text: string; truncated: boolean } {
  const words = s.trim().split(/\s+/).filter(Boolean);
  if (words.length <= max) return { text: words.join(' '), truncated: false };
  return { text: words.slice(0, max).join(' '), truncated: true };
}

function dropUnknownIds(
  ids: string[],
  known: Set<string>,
  path: string,
): { kept: string[]; fixes: TierIssue[] } {
  const fixes: TierIssue[] = [];
  const kept: string[] = [];
  for (const id of ids) {
    if (known.has(id)) kept.push(id);
    else fixes.push(warning(path, 'unknown_item_ref', `dropped ${id}`));
  }
  return { kept, fixes };
}

function normTl(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[…!.?,]+$/g, '')
    .trim();
}

/**
 * @deprecated Prefer day-spec `pages` order. Kept only when no pageOrder is set
 * (legacy packs without a day spec).
 */
function orderPagesByStory(
  pages: OutlineResult['pages'],
  story: StoryHandoff | undefined,
): OutlineResult['pages'] {
  if (!story?.item_first_index?.length) return pages;
  const firstLine = new Map(
    story.item_first_index.map((e) => [e.id, e.line]),
  );
  const score = (p: OutlineResult['pages'][number]) => {
    if (p.preset === 'story' || p.role === 'intro') return -1;
    const lines = (p.introduces ?? [])
      .map((id) => firstLine.get(id))
      .filter((n): n is number => n != null);
    if (!lines.length) return 999;
    return Math.min(...lines);
  };
  return [...pages].sort((a, b) => score(a) - score(b));
}

/** Force page list to match day-spec `pages` exactly (same presets, same order). */
function orderPagesBySpec(
  pages: OutlineResult['pages'],
  pageOrder: string[],
  fixes: TierIssue[],
): OutlineResult['pages'] {
  const byPreset = new Map<string, OutlineResult['pages'][number]>();
  for (const p of pages) {
    if (!byPreset.has(p.preset)) byPreset.set(p.preset, p);
  }
  const out: OutlineResult['pages'] = [];
  for (const raw of pageOrder) {
    const parsed = PresetSchema.safeParse(raw);
    if (!parsed.success) {
      fixes.push(
        fix('pages', 'spec_page_dropped', `dropped unknown preset ${raw}`),
      );
      continue;
    }
    const preset = parsed.data;
    const existing = byPreset.get(preset);
    if (existing) {
      out.push(existing);
      byPreset.delete(preset);
      continue;
    }
    fixes.push(
      fix('pages', 'spec_page_stub', `inserted missing preset ${preset} from day spec`),
    );
    out.push({
      index: out.length,
      page_id: `p_${preset}`,
      preset,
      mode: modeForPreset(preset),
      title: preset,
      purpose: '',
      introduces: [],
      assumes: [],
      handoff: '',
      ...(preset === 'story' ? { role: 'intro' as const } : {}),
    });
  }
  for (const leftover of byPreset.values()) {
    fixes.push(
      fix(
        `pages[${leftover.index}]`,
        'spec_page_dropped',
        `dropped ${leftover.preset} (not in day-spec pages)`,
      ),
    );
  }
  return out;
}

const GRAMMAR_PRESETS = new Set(['pattern', 'compare']);

/** Code-owned outline fixes: recycle strip, unique presets, story pointer, early_chunks. */
function postProcessOutline(
  outline: OutlineResult,
  opts: {
    recycleIds: string[];
    earlyChunks: string[];
    isStory: boolean;
    items: KnownIdTl[];
    story?: StoryHandoff;
    /** Authored core-items flow (ids + rw:N); rw refs stripped for outline. */
    authoredFlow?: string[] | null;
    /** Today's new core item ids (cards/introduces = these only, never recycle). */
    todayCoreIds?: string[];
    /** Emit pattern/compare only when true. */
    emitGrammar?: boolean;
    /**
     * Day-spec `pages` — authoritative order. When set, skip story-based
     * reordering and force the final page list to match exactly.
     */
    pageOrder?: string[];
  },
): { outline: OutlineResult; fixes: TierIssue[] } {
  const fixes: TierIssue[] = [];
  const recycle = new Set(opts.recycleIds);
  const todayCore = new Set(opts.todayCoreIds ?? []);
  let pages = outline.pages.map((p) => {
    const kept = (p.introduces ?? []).filter((id) => {
      if (recycle.has(id)) {
        fixes.push(
          fix(
            `pages[${p.index}].introduces`,
            'recycle_intro',
            `removed recycle ${id}`,
          ),
        );
        return false;
      }
      return true;
    });
    return { ...p, introduces: kept };
  });

  // Drop grammar pages when the day has no new pattern + grammar_focus.
  if (opts.emitGrammar === false) {
    pages = pages.filter((p) => {
      if (GRAMMAR_PRESETS.has(p.preset)) {
        fixes.push(
          fix(
            `pages[${p.index}]`,
            'grammar_page_skipped',
            `dropped ${p.preset} (no new grammar_focus/pattern)`,
          ),
        );
        return false;
      }
      return true;
    });
  }

  // Drop model-emitted story pages — code owns the intro story pointer.
  pages = pages.filter((p) => {
    if (p.preset === 'story') {
      fixes.push(fix(`pages[${p.index}]`, 'story_owned', 'dropped model story page'));
      return false;
    }
    return true;
  });

  // No scene page in new lessons — story scene image stays in StoryPlayer only.
  pages = pages.filter((p) => {
    if (p.preset === 'scene') {
      fixes.push(
        fix(
          `pages[${p.index}]`,
          'scene_retired',
          'dropped scene page (story image in StoryPlayer)',
        ),
      );
      return false;
    }
    return true;
  });

  // If vocab_flow is present, drop legacy dictionary/phrases siblings.
  {
    const hasVocab = pages.some((p) => p.preset === 'vocab_flow');
    if (hasVocab) {
      const before = pages.length;
      pages = pages.filter((p) => {
        if (p.preset === 'dictionary' || p.preset === 'phrases') {
          fixes.push(
            fix(
              `pages[${p.index}]`,
              'vocab_flow_replace',
              `dropped ${p.preset} (vocab_flow present)`,
            ),
          );
          return false;
        }
        return true;
      });
      if (pages.length !== before) {
        // fall through
      }
    }
  }

  // Collapse dictionary + phrases into one vocab_flow (new days / PAGE_PLAN).
  {
    const dictPages = pages.filter((p) => p.preset === 'dictionary');
    const phrasePages = pages.filter((p) => p.preset === 'phrases');
    const hasVocab = pages.some((p) => p.preset === 'vocab_flow');
    if (!hasVocab && (dictPages.length || phrasePages.length)) {
      const firstIdx = Math.min(
        ...[...dictPages, ...phrasePages].map((p) =>
          pages.findIndex((x) => x === p),
        ),
      );
      const mergedIntro = [
        ...new Set([
          ...dictPages.flatMap((p) => p.introduces ?? []),
          ...phrasePages.flatMap((p) => p.introduces ?? []),
        ]),
      ];
      const title =
        phrasePages[0]?.title ||
        dictPages[0]?.title ||
        'الكلمات والجمل';
      const purpose =
        phrasePages[0]?.purpose ||
        dictPages[0]?.purpose ||
        'شوف كلمات وجمل اليوم';
      const drop = new Set([...dictPages, ...phrasePages]);
      const next: typeof pages = [];
      let inserted = false;
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i]!;
        if (drop.has(p)) {
          if (!inserted && i === firstIdx) {
            next.push({
              ...p,
              preset: 'vocab_flow',
              mode: modeForPreset('vocab_flow'),
              title,
              purpose,
              introduces: mergedIntro,
            });
            inserted = true;
          }
          fixes.push(
            fix(
              `pages[${p.index}]`,
              'vocab_flow_merge',
              `collapsed ${p.preset} into vocab_flow`,
            ),
          );
          continue;
        }
        next.push(p);
      }
      if (!inserted) {
        next.splice(Math.max(0, firstIdx), 0, {
          index: firstIdx,
          page_id: 'p_vocab_flow',
          preset: 'vocab_flow',
          mode: modeForPreset('vocab_flow'),
          title,
          purpose,
          introduces: mergedIntro,
          assumes: [],
          handoff: '',
        });
      }
      pages = next;
    }
  }

  // Unique presets — keep first occurrence of each.
  const seen = new Set<string>();
  const deduped: typeof pages = [];
  for (const p of pages) {
    if (seen.has(p.preset)) {
      fixes.push(
        fix(`pages[${p.index}]`, 'duplicate_preset', `dropped duplicate ${p.preset}`),
      );
      continue;
    }
    seen.add(p.preset);
    deduped.push(p);
  }
  pages = deduped;

  // Day-spec pages win: never reorder by story first-appearance.
  // Weekly story / test days without a pageOrder: story pointer only.
  if (opts.pageOrder?.length) {
    if (opts.story?.story_id && opts.pageOrder.includes('story')) {
      const hasStory = pages.some((p) => p.preset === 'story');
      if (!hasStory) {
        pages = [
          {
            index: 0,
            page_id: 'p0_story',
            preset: 'story',
            mode: modeForPreset('story'),
            role: 'intro' as const,
            title: 'القصة',
            purpose: opts.isStory
              ? 'قصة الأسبوع'
              : 'شوف الموقف قبل التفصيل',
            introduces: [],
            assumes: [...opts.recycleIds],
            handoff: `story_id:${opts.story.story_id}`,
          },
          ...pages,
        ];
        fixes.push(
          fix('pages', 'story_pointer', 'prepended intro story pointer page'),
        );
      } else {
        pages = pages.map((p) =>
          p.preset === 'story'
            ? {
                ...p,
                role: 'intro' as const,
                handoff: `story_id:${opts.story!.story_id}`,
                assumes: [...opts.recycleIds],
              }
            : p,
        );
      }
    }
    pages = orderPagesBySpec(pages, opts.pageOrder, fixes);
  } else if (!opts.isStory) {
    pages = orderPagesByStory(pages, opts.story);
    if (opts.story?.story_id) {
      pages = [
        {
          index: 0,
          page_id: 'p0_story',
          preset: 'story',
          mode: modeForPreset('story'),
          role: 'intro' as const,
          title: 'القصة',
          purpose: 'شوف الموقف قبل التفصيل',
          introduces: [],
          assumes: [...opts.recycleIds],
          handoff: `story_id:${opts.story.story_id}`,
        },
        ...pages,
      ];
      fixes.push(
        fix('pages', 'story_pointer', 'prepended intro story pointer page'),
      );
    } else {
      fixes.push(
        fix(
          'pages',
          'story_missing',
          'no story handoff — skipped page 0 / replay; pages ordered by core items',
        ),
      );
    }
  } else {
    pages = [];
    if (opts.story?.story_id) {
      pages = [
        {
          index: 0,
          page_id: 'p0_story',
          preset: 'story',
          mode: modeForPreset('story'),
          role: 'intro' as const,
          title: 'القصة',
          purpose: 'قصة الأسبوع',
          introduces: [],
          assumes: [...opts.recycleIds],
          handoff: `story_id:${opts.story.story_id}`,
        },
      ];
      fixes.push(
        fix('pages', 'story_pointer', 'prepended intro story pointer page'),
      );
    }
  }

  pages = pages.map((p, i) => ({
    ...p,
    index: i,
    page_id: `p${i}_${p.preset}`,
    ...(i === 0 && p.preset === 'story'
      ? { role: 'intro' as const, introduces: [] as string[] }
      : {}),
  }));

  // early_chunks → vocab_flow (preferred) or legacy phrases page
  if (opts.earlyChunks.length) {
    const target =
      pages.find((p) => p.preset === 'vocab_flow') ??
      pages.find((p) => p.preset === 'phrases');
    if (target) {
      const chunkIds: string[] = [];
      for (const chunk of opts.earlyChunks) {
        const n = normTl(chunk);
        const hit = opts.items.find(
          (it) =>
            (it.type === 'phrase' || it.type === 'sentence') &&
            normTl(it.tl).includes(n),
        );
        if (hit) chunkIds.push(hit.id);
      }
      const merged = [...new Set([...target.introduces, ...chunkIds])];
      if (merged.length !== target.introduces.length) {
        fixes.push(
          fix(
            `pages[${target.index}].introduces`,
            'early_chunks',
            `added ${chunkIds.join(', ')}`,
          ),
        );
      }
      target.introduces = merged;
    }
  }

  // vocab_flow introduces = authored flow (core ids) or computed uses order
  {
    const vf = pages.find((p) => p.preset === 'vocab_flow');
    if (vf) {
      // Value rows emitted for picture-card / words sets are bank flashcards,
      // not separate vocab_flow introduces — the parent set id expands in buildFlow.
      const setValueCardIds = new Set<string>();
      for (const it of opts.items) {
        if (it.type !== 'set') continue;
        for (const v of it.values ?? []) {
          if (typeof v.id === 'string' && v.id.trim()) {
            setValueCardIds.add(v.id.trim());
          }
        }
      }
      const isTodayCard = (id: string) => {
        if (recycle.has(id) || id.startsWith('pattern.')) return false;
        if (setValueCardIds.has(id)) return false;
        if (todayCore.size > 0) return todayCore.has(id);
        // Fallback: non-recycle word/phrase/verb/set from bank
        return (
          id.startsWith('word.') ||
          id.startsWith('phrase.') ||
          id.startsWith('numbers.') ||
          id.startsWith('set.') ||
          (/^verb\.[a-z_]+$/i.test(id) && !id.includes(':'))
        );
      };
      const wordIds = opts.items
        .filter(
          (it) =>
            (it.type === 'word' ||
              it.type === 'verb' ||
              it.type === 'set') &&
            isTodayCard(it.id),
        )
        .map((it) => it.id);
      const phraseIds = opts.items
        .filter(
          (it) =>
            (it.type === 'phrase' || it.type === 'sentence') &&
            isTodayCard(it.id),
        )
        .map((it) => it.id);
      const candidateIds = [
        ...new Set([
          ...wordIds,
          ...phraseIds,
          ...vf.introduces.filter(isTodayCard),
        ]),
      ];
      // Authored flow may reference rw:N — outline only has core items; keep
      // core ids in flow order and drop rw refs until assemble weaves them.
      const flowCore = opts.authoredFlow?.length
        ? opts.authoredFlow.filter(
            (e) => !/^rw:\d+$/.test(e) && !recycle.has(e),
          )
        : undefined;
      const ordered = orderFlowContent({
        flow: flowCore,
        candidateIds,
        items: opts.items
          .filter((it) => isTodayCard(it.id))
          .map((it) => ({
            id: it.id,
            type: it.type,
            tl: it.tl,
            uses: (it as { uses?: string[] }).uses,
            real_world: Boolean((it as { real_world?: boolean }).real_world),
          })),
        itemFirstIndex: opts.story?.item_first_index,
      }).filter(isTodayCard);
      if (
        ordered.length !== vf.introduces.length ||
        ordered.some((id, i) => id !== vf.introduces[i])
      ) {
        fixes.push(
          fix(
            `pages[${vf.index}].introduces`,
            'vocab_flow_order',
            opts.authoredFlow?.length
              ? `set ${ordered.length} ids from authored flow (new only)`
              : `set ${ordered.length} word+phrase ids (new only)`,
          ),
        );
      }
      vf.introduces = ordered;
    }
  }

  // Final recycle strip after merge (merge/order can re-add recycle ids).
  pages = pages.map((p) => {
    const before = p.introduces ?? [];
    const kept = before.filter((id) => {
      if (recycle.has(id)) {
        fixes.push(
          fix(
            `pages[${p.index}].introduces`,
            'recycle_intro_final',
            `removed recycle ${id}`,
          ),
        );
        return false;
      }
      if (
        todayCore.size > 0 &&
        p.preset === 'vocab_flow' &&
        !todayCore.has(id) &&
        !id.startsWith('phrase.rw.')
      ) {
        fixes.push(
          fix(
            `pages[${p.index}].introduces`,
            'non_today_intro',
            `removed non-today ${id}`,
          ),
        );
        return false;
      }
      return true;
    });
    return { ...p, introduces: kept };
  });

  // Dictionary introduces = every word.* from today's bank (never a subset) — legacy packs
  {
    const dictPage = pages.find((p) => p.preset === 'dictionary');
    if (dictPage) {
      const wordIds = opts.items
        .filter((it) => it.type === 'word')
        .map((it) => it.id);
      if (wordIds.length) {
        const merged = [...new Set([...wordIds, ...dictPage.introduces])];
        // Prefer core word order first, then any non-word introduces already there
        const ordered = [
          ...wordIds,
          ...merged.filter((id) => !wordIds.includes(id)),
        ];
        if (
          ordered.length !== dictPage.introduces.length ||
          ordered.some((id, i) => id !== dictPage.introduces[i])
        ) {
          fixes.push(
            fix(
              `pages[${dictPage.index}].introduces`,
              'dictionary_all_words',
              `set ${wordIds.length} word ids`,
            ),
          );
        }
        dictPage.introduces = ordered;
      }
    }
  }

  // «بيقولوها كده»: woven into vocab_flow for new lessons (00 2026-11-13).
  // Legacy packs without vocab_flow still get a separate real_world page after
  // dictionary/phrases. Skip on weekly story days (pages already emptied above).
  // When day-spec pageOrder is set, never insert/drop presets outside that list.
  if (!opts.isStory) {
    const allowRwPage = opts.pageOrder?.includes('real_world') ?? false;
    pages = pages.filter((p) => {
      if (p.preset === 'real_world' && !allowRwPage) {
        fixes.push(
          fix(
            `pages[${p.index}]`,
            'real_world_owned',
            'dropped model real_world page',
          ),
        );
        return false;
      }
      return true;
    });
    const hasVocabFlow = pages.some((p) => p.preset === 'vocab_flow');
    if (hasVocabFlow || opts.pageOrder?.length) {
      if (hasVocabFlow) {
        fixes.push(
          fix(
            'pages',
            'real_world_in_vocab_flow',
            'real_world phrases weave into vocab_flow (no separate page)',
          ),
        );
      }
    } else {
      const rwEntry = {
        index: 0,
        page_id: 'p_real_world',
        preset: 'real_world' as const,
        mode: modeForPreset('real_world'),
        title: 'بيقولوها كده',
        purpose: 'عبارات الناس فعلاً بتقولها',
        introduces: [] as string[],
        assumes: [] as string[],
        handoff: '',
      };
      const dictIdx = pages.findIndex((p) => p.preset === 'dictionary');
      const phrasesIdx = pages.findIndex((p) => p.preset === 'phrases');
      let insertAfter = -1;
      let insertNote = 'appended real_world as last detail';
      if (dictIdx >= 0) {
        insertAfter = dictIdx;
        insertNote = 'inserted real_world after dictionary';
      } else if (phrasesIdx >= 0) {
        insertAfter = phrasesIdx;
        insertNote = 'inserted real_world after phrases';
      }
      if (insertAfter >= 0) {
        pages = [
          ...pages.slice(0, insertAfter + 1),
          rwEntry,
          ...pages.slice(insertAfter + 1),
        ];
      } else {
        pages = [...pages, rwEntry];
      }
      fixes.push(fix('pages', 'real_world_insert', insertNote));
    }
    pages = pages.map((p, i) => ({
      ...p,
      index: i,
      page_id: `p${i}_${p.preset}`,
      ...(i === 0 && p.preset === 'story'
        ? { role: 'intro' as const, introduces: [] as string[] }
        : {}),
    }));
  }

  // Final assert: day-spec pages stay exact after later inserts/filters.
  if (opts.pageOrder?.length) {
    pages = orderPagesBySpec(pages, opts.pageOrder, fixes);
    pages = pages.map((p, i) => ({
      ...p,
      index: i,
      page_id: `p${i}_${p.preset}`,
      ...(i === 0 && p.preset === 'story'
        ? { role: 'intro' as const, introduces: [] as string[] }
        : {}),
    }));
  }
  const assumed = fillEmptyDetailAssumes(pages);
  for (const row of assumed.filled) {
    fixes.push(
      fix(
        `pages[${row.index}].assumes`,
        'assume_prior',
        `assumes ${row.assumes.join(', ')}`,
      ),
    );
  }
  pages = assumed.pages;

  return { outline: { ...outline, pages }, fixes };
}

export async function runOutlineJob(opts: {
  brief: LessonBrief;
  items: KnownIdTl[];
  story?: StoryHandoff;
}): Promise<{
  outline: OutlineResult;
  issues: string[];
  fatals: TierIssue[];
  fixes: TierIssue[];
  warnings: TierIssue[];
  flagged: boolean;
  retries: number;
  auto_fix_count: number;
  timing: Awaited<ReturnType<typeof callJobTool>>['timing'];
  tokens: Awaited<ReturnType<typeof callJobTool>>['tokens'];
  over_budget: boolean;
  model: string;
  provider: Awaited<ReturnType<typeof callJobTool>>['provider'];
  userBody: string;
  systemModules: { name: string; version: string }[];
}> {
  const presets =
    opts.brief.planned_presets.length > 0
      ? opts.brief.planned_presets
      : [...getDaySpec('pt-PT', opts.brief.day).pages];
  // Spec pages are authoritative — outline may not add or remove.
  const pagePlan =
    presets.map((p, i) => `${i + 1}. ${p}`).join('\n') ||
    '(choose presets that fit)';

  const knownIds = new Set(opts.items.map((i) => i.id));
  const itemLines = opts.items
    .map((i) => `${i.id} (${i.type}): ${i.tl}`)
    .join('\n');

  const storyBlock = opts.story
    ? `STORY (already written — detail pages follow item order; quote real line indexes in tips/examples)
story_id: ${opts.story.story_id}
setting: ${opts.story.setting}
lines:
${opts.story.lines.map((l) => `  [${l.index}] ${l.speaker}: ${l.tl}  ids=[${l.ids.join(',')}]`).join('\n')}
item_first_index: ${opts.story.item_first_index.map((e) => `${e.id}@${e.line}`).join(', ')}
`
    : '(no story handoff)';

  const daySpec = getDaySpec('pt-PT', opts.brief.day);
  let user = `STAGE: OUTLINE ONLY
Return { "pages": [...] } via submit_outline.
Each page: index, preset, title_eg, introduces[], purpose_eg (≤15 words).
Use only ITEM_DIGEST ids in introduces — do not invent new ids.
Code sets page_id and mode.
Do NOT emit a story preset — code prepends the intro story pointer from STORY.
Order detail pages so items appear in the same order as STORY item_first_index.
Tips/examples on later pages must quote real story line indexes only.

STORY
${storyBlock}

PAGE_PLAN
${pagePlan}

ITEM_DIGEST
${itemLines || '(none)'}
`;
  user = appendPromptNote(user, daySpec, 'pages');

  const systemModules = [
    { name: 'core', version: '1' },
    { name: 'outline', version: '1' },
  ];

  const buildFromTool = (data: z.infer<typeof OutlineToolSchema>) => {
    const fixes: TierIssue[] = [];
    const warnings: TierIssue[] = [];
    const pages = data.pages.map((p, i) => {
      const purpose = truncateWords(p.purpose_eg, 15);
      if (purpose.truncated) {
        fixes.push(
          fix(`pages[${i}].purpose_eg`, 'purpose_truncate', 'truncated to 15 words'),
        );
      }
      const intro = dropUnknownIds(
        p.introduces ?? [],
        knownIds,
        `pages[${i}].introduces`,
      );
      fixes.push(...intro.fixes);
      const page_id = `p${p.index}_${p.preset}`;
      return {
        index: p.index,
        page_id,
        preset: p.preset,
        mode: modeForPreset(p.preset),
        title: p.title_eg,
        purpose: purpose.text,
        introduces: intro.kept,
        assumes: [] as string[],
        handoff: '',
      };
    });
    const rawOutline: OutlineResult = {
      items: opts.items.map((i) => ({
        type: i.type,
        id: i.id,
        tl: i.tl,
      })) as OutlineResult['items'],
      pages,
    };
    const emitGrammar =
      opts.brief.grammar_focus !== 'none' &&
      opts.brief.core_items.some((c) => c.kind === 'pattern');
    const processed = postProcessOutline(rawOutline, {
      recycleIds: opts.brief.recycle_ids,
      earlyChunks: opts.brief.early_chunks_tl,
      isStory: opts.brief.planned_presets.every(
        (p) => p === 'story' || p === 'test',
      ) && opts.brief.no_new_items,
      items: opts.items,
      story: opts.story,
      authoredFlow: opts.brief.authored_flow,
      todayCoreIds: opts.brief.core_items
        .filter((c) => c.kind !== 'pattern')
        .map((c) => c.id),
      emitGrammar,
      pageOrder:
        opts.brief.planned_presets.length > 0
          ? opts.brief.planned_presets
          : undefined,
    });
    fixes.push(...processed.fixes);
    const outline = processed.outline;
    const outlineIssues = validateOutline(outline);
    for (const iss of outlineIssues) {
      warnings.push(warning(iss.path, iss.rule, iss.message));
    }
    return { outline, fixes, warnings };
  };

  let call = await callJobTool({
    kind: 'outline',
    label: 'outline',
    systemPrompt: buildOutlineSystemPrompt(),
    brief: opts.brief,
    userBody: user,
    toolName: 'submit_outline',
    toolDescription: 'Submit the day outline pages.',
    schema: OutlineToolSchema,
    systemModules,
  });

  let retries = 0;
  let parsed = OutlineToolSchema.safeParse(call.data);
  if (!parsed.success || !Array.isArray((call.data as { pages?: unknown })?.pages)) {
    retries = 1;
    const hints = formatRetryHints([
      fatal(
        'pages',
        'schema',
        parsed.success
          ? 'missing pages'
          : parsed.error.issues[0]?.message ?? 'schema failed',
      ),
    ]);
    call = await callJobTool({
      kind: 'outline',
      label: 'outline:retry',
      systemPrompt: buildOutlineSystemPrompt(),
      brief: opts.brief,
      userBody: `${user}\n\n${hints}`,
      toolName: 'submit_outline',
      toolDescription: 'Submit the day outline pages.',
      schema: OutlineToolSchema,
    });
    parsed = OutlineToolSchema.safeParse(call.data);
    if (!parsed.success) {
      return {
        outline: { items: [], pages: [] },
        issues: [],
        fatals: [fatal('pages', 'schema', 'outline schema failed after retry')],
        fixes: [],
        warnings: [],
        flagged: true,
        retries,
        auto_fix_count: 0,
        timing: call.timing,
        tokens: call.tokens,
        over_budget: call.over_budget,
        model: call.model,
        provider: call.provider,
        userBody: user,
        systemModules,
      };
    }
  }

  let built = buildFromTool(parsed.data);
  // One retry only if somehow empty pages (fatal)
  if (!built.outline.pages.length && retries === 0) {
    retries = 1;
    call = await callJobTool({
      kind: 'outline',
      label: 'outline:retry',
      systemPrompt: buildOutlineSystemPrompt(),
      brief: opts.brief,
      userBody: `${user}\n\n${formatRetryHints([fatal('pages', 'empty', 'need ≥1 page')])}`,
      toolName: 'submit_outline',
      toolDescription: 'Submit the day outline pages.',
      schema: OutlineToolSchema,
    });
    parsed = OutlineToolSchema.safeParse(call.data);
    if (parsed.success) built = buildFromTool(parsed.data);
  }

  const fatals: TierIssue[] = !built.outline.pages.length
    ? [fatal('pages', 'empty', 'no pages after retry')]
    : [];

  return {
    outline: built.outline,
    issues: built.warnings.map((w) => `${w.rule}: ${w.path}: ${w.message}`),
    fatals,
    fixes: built.fixes,
    warnings: built.warnings,
    flagged: built.warnings.length > 0 || built.fixes.length > 0,
    retries,
    auto_fix_count: built.fixes.length,
    timing: call.timing,
    tokens: call.tokens,
    over_budget: call.over_budget,
    model: call.model,
    provider: call.provider,
    userBody: user,
    systemModules,
  };
}
