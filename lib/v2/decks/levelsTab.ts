/**
 * Learner «المستويات» tab: levels → topics → small decks + path (21 §5 / §9).
 * Home loads one CEFR band per call; path meta is a separate lean query.
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2ItemStateModel,
  V2OfficialDeckModel,
  V2UserDeckModel,
} from '@/lib/v2/mongo/models';
import {
  LEVELS_TAB,
  type VocabLevel,
} from './importVocabLevels';
import {
  currentPathDeckKey,
  isPathLocked,
  normalizeStartingLevel,
  pickMeaning,
  sortPathDecks,
  type LevelsPathDeck,
  type LevelsPathItemProgress,
} from './levelsPath';
import {
  normalizePracticePace,
  paceLineMinutes,
  type PracticePace,
} from '@/lib/v2/practice/newCardBudget';
import { getAuthDb } from '@/lib/v2/auth/getAuthDb';
import { findV2UserDoc, updateV2UserDoc } from '@/lib/v2/auth/v2UserDoc';
import { toArDigits } from '@/lib/v2/formatAr';
import { countHomeNumbers } from '@/lib/v2/progress/levels';
import { itemProgress } from '@/lib/v2/progress/itemProgress';
import type { ItemState } from '@/lib/v2/progress';
import { userLocalDate } from '@/lib/v2/progress/userLocalDate';

export type LevelsDeckRow = {
  key: string;
  deck_id: string;
  deck_ref: string;
  level: VocabLevel;
  topic_id: string;
  topic_order: number;
  deck_order: number;
  title_tl: string;
  title_ar: string;
  total: number;
  learned: number;
  due_today: number;
  locked: boolean;
  /** Path current deck. */
  is_current: boolean;
  image_url: string | null;
  preview_image_urls: string[];
};

export type LevelsTopicSection = {
  id: string;
  level: VocabLevel;
  order: number;
  title_tl: string;
  title_ar: string;
  decks: LevelsDeckRow[];
};

export type LevelsLevelSection = {
  level: VocabLevel;
  topics: LevelsTopicSection[];
};

export type LevelsTabHome = {
  empty: boolean;
  needs_starting_level: boolean;
  starting_level: VocabLevel;
  path_deck_key: string | null;
  path_topic_title: string | null;
  path_deck_title: string | null;
  say_count: number;
  understand_count: number;
  pace: PracticePace;
  pace_line: string;
  levels: LevelsLevelSection[];
  /** Flat topics in path order (21 §9). */
  topics: LevelsTopicSection[];
  /** Flat decks for search / continue chips. */
  decks: LevelsDeckRow[];
  /** Present on per-level responses. */
  level?: VocabLevel;
};

/** Lean meta for progressive client load (no deck titles). */
export type LevelsTabMeta = {
  needs_starting_level: boolean;
  starting_level: VocabLevel;
  path_deck_key: string | null;
  path_topic_title: string | null;
  path_deck_title: string | null;
  say_count: number;
  understand_count: number;
  pace: PracticePace;
  pace_line: string;
  /** All small-deck keys in path order (lock/current on the client). */
  ordered_keys: string[];
  empty: boolean;
};

/** @deprecated Rev.1 mega-group shape — kept for older clients during cutover. */
export type LevelsGroupSummary = {
  id: string;
  deck_id: string;
  deck_ref: string;
  level: VocabLevel;
  title_tl: string;
  title_ar: string;
  order: number;
  total: number;
  learned: number;
  due_today: number;
  studied: boolean;
  image_url: string | null;
};

const LEVEL_ORDER: VocabLevel[] = ['A1', 'A2', 'B1'];

function titleFromMap(
  map: Record<string, string> | null | undefined,
  fallback: string,
): { title_tl: string; title_ar: string } {
  const title_ar = pickMeaning(map, 'ar') || fallback;
  const title_tl =
    pickMeaning(map, 'en') ||
    pickMeaning(map, 'pt-PT') ||
    pickMeaning(map, 'pt') ||
    fallback;
  return { title_tl, title_ar };
}

function stageOf(doc: Record<string, unknown> | undefined): number {
  if (!doc) return 1;
  const n = Number(doc.stage ?? 1);
  return [1, 2, 3, 4].includes(n) ? n : 1;
}

function paceLineAr(pace: PracticePace): string {
  const label =
    pace === 'light' ? 'خفيف' : pace === 'intense' ? 'مكثّف' : 'عادي';
  return `${label} · حوالي ${toArDigits(paceLineMinutes(pace))} دقيقة كروت في اليوم`;
}

function isSmallLevelsKey(key: string): boolean {
  return Boolean(key && key.includes('.d') && !key.startsWith('vocab-'));
}

async function readPractice(user_id: string): Promise<{
  startingRaw: unknown;
  paceRaw: unknown;
}> {
  try {
    const db = await getAuthDb();
    const userDoc = await findV2UserDoc(db, user_id);
    const practice = (userDoc?.practice ?? {}) as Record<string, unknown>;
    return {
      startingRaw: practice.levels_starting_level,
      paceRaw: practice.pace,
    };
  } catch {
    return { startingRaw: undefined, paceRaw: undefined };
  }
}

/** Bulk upsert user×deck rows — one round-trip (replaces N× addDeckToUser). */
async function ensureOfficialDecksForUser(
  user_id: string,
  deck_ids: string[],
): Promise<void> {
  if (!deck_ids.length) return;
  const now = new Date();
  await V2UserDeckModel().bulkWrite(
    deck_ids.map((deck_id) => ({
      updateOne: {
        filter: { user_id, deck_id },
        update: {
          $setOnInsert: {
            user_id,
            deck_id,
            deck_kind: 'official',
            added_at: now,
            new_cards_by_day: {},
            state: 'none',
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
}

type LeanPathDoc = {
  _id: unknown;
  key?: string;
  level?: string;
  topic_id?: string;
  topic_order?: number;
  deck_order?: number;
  item_ids?: string[];
  title_ar?: string;
  topic_title?: Record<string, string>;
  title?: Record<string, string>;
};

function pathFromLean(docs: LeanPathDoc[]): LevelsPathDeck[] {
  const out: LevelsPathDeck[] = [];
  for (const d of docs) {
    const level = (String(d.level ?? 'A1') as VocabLevel) || 'A1';
    if (level !== 'A1' && level !== 'A2' && level !== 'B1') continue;
    const key = String(d.key ?? '');
    if (!isSmallLevelsKey(key)) continue;
    out.push({
      key,
      level,
      topic_id: String(d.topic_id ?? key.replace(/\.d\d+$/, '')),
      topic_order: Number(d.topic_order ?? 0),
      deck_order: Number(d.deck_order ?? 0),
      item_ids: Array.isArray(d.item_ids) ? d.item_ids.map(String) : [],
    });
  }
  return sortPathDecks(out);
}

async function loadProgress(
  user_id: string,
  item_ids: string[],
): Promise<{
  stateById: Map<string, Record<string, unknown>>;
  progress: Map<string, LevelsPathItemProgress>;
  itemStates: ItemState[];
}> {
  const stateById = new Map<string, Record<string, unknown>>();
  const progress = new Map<string, LevelsPathItemProgress>();
  const itemStates: ItemState[] = [];
  if (!item_ids.length) return { stateById, progress, itemStates };

  const states = await V2ItemStateModel()
    .find({ user_id, item_id: { $in: item_ids } })
    .lean();

  for (const s of states) {
    const rec = s as unknown as Record<string, unknown>;
    const id = String(rec.item_id);
    stateById.set(id, rec);
    const stage = stageOf(rec);
    progress.set(id, { stage });
    const levels = (rec.levels ?? {}) as Record<string, number>;
    const card = (rec.card ?? {}) as Record<string, unknown>;
    const dueRaw = card.dueAt;
    const dueAt =
      dueRaw == null
        ? null
        : dueRaw instanceof Date
          ? dueRaw.toISOString()
          : String(dueRaw);
    itemStates.push({
      user_id,
      item_id: id,
      target_lang: 'pt-PT',
      introducedDay: 1,
      usedCorrectlyIn: [],
      levels: {
        heard: Number(levels.heard ?? 0),
        understood: Number(levels.understood ?? 0),
        said: Number(levels.said ?? 0),
        used: Number(levels.used ?? 0),
      },
      skills: {},
      card: {
        interval: Number(card.interval ?? 0),
        dueAt,
        masteryLevel: card.masteryLevel === 'mastered' ? 'mastered' : 'learning',
        consecutiveCorrect: Number(card.consecutiveCorrect ?? 0),
        face: 'recognize',
        knowCheckDueAt: null,
      },
      lastImplicitReviewLocalDate: null,
      weakToolIds: [],
      opt_in_card: true,
      stage: stage as ItemState['stage'],
      stage_at: (rec.stage_at as string | null) ?? null,
    });
  }
  return { stateById, progress, itemStates };
}

/** Fast path meta: lean keys + item states only. */
export async function getLevelsTabMeta(opts: {
  user_id: string;
  targetLang?: string;
}): Promise<LevelsTabMeta> {
  const empty: LevelsTabMeta = {
    needs_starting_level: true,
    starting_level: 'A1',
    path_deck_key: null,
    path_topic_title: null,
    path_deck_title: null,
    say_count: 0,
    understand_count: 0,
    pace: 'normal',
    pace_line: paceLineAr('normal'),
    ordered_keys: [],
    empty: true,
  };
  if (!mongoConfigured()) return empty;
  await connectMongo();

  const { startingRaw, paceRaw } = await readPractice(opts.user_id);
  const hasExplicitStart =
    startingRaw === 'A1' || startingRaw === 'A2' || startingRaw === 'B1';
  const starting_level = normalizeStartingLevel(startingRaw ?? 'A1');
  const pace = normalizePracticePace(paceRaw);

  const target_lang = opts.targetLang ?? 'pt-PT';
  const lean = (await V2OfficialDeckModel()
    .find({
      target_lang,
      tab: LEVELS_TAB,
      status: 'published',
      level: { $in: LEVEL_ORDER },
    })
    .select({
      key: 1,
      level: 1,
      topic_id: 1,
      topic_order: 1,
      deck_order: 1,
      item_ids: 1,
      title_ar: 1,
      topic_title: 1,
      title: 1,
    })
    .lean()) as LeanPathDoc[];

  const pathInput = pathFromLean(lean);
  if (!pathInput.length) {
    return {
      ...empty,
      needs_starting_level: !hasExplicitStart,
      starting_level,
      pace,
      pace_line: paceLineAr(pace),
    };
  }

  const allItemIds = pathInput.flatMap((d) => d.item_ids);
  const { progress, itemStates } = await loadProgress(
    opts.user_id,
    allItemIds,
  );
  const { says: say_count, understands: understand_count } =
    countHomeNumbers(itemStates, {
      today: userLocalDate('Africa/Cairo'),
    });

  const path_deck_key = currentPathDeckKey(
    pathInput,
    starting_level,
    progress,
  );
  const pathMeta = path_deck_key
    ? lean.find((d) => String(d.key) === path_deck_key)
    : null;
  const topicMap = (pathMeta?.topic_title ?? {}) as Record<string, string>;
  const pathTopic = pathMeta
    ? titleFromMap(topicMap, String(pathMeta.topic_id ?? ''))
    : null;
  const deckTitle =
    (pathMeta?.title_ar && String(pathMeta.title_ar).trim()) ||
    (pathMeta?.title
      ? titleFromMap(pathMeta.title as Record<string, string>, '').title_ar
      : '') ||
    null;

  return {
    needs_starting_level: !hasExplicitStart,
    starting_level,
    path_deck_key,
    path_topic_title: pathTopic?.title_ar || null,
    path_deck_title: deckTitle,
    say_count,
    understand_count,
    pace,
    pace_line: paceLineAr(pace),
    ordered_keys: pathInput.map((d) => d.key),
    empty: false,
  };
}

/**
 * One CEFR band of decks. Pass `level` (required for progressive load).
 * Uses a lean path skeleton for lock/current flags.
 */
export async function getLevelsTabHome(opts: {
  user_id: string;
  now?: Date;
  targetLang?: string;
  uiLang?: string;
  /** When set, only this band’s titles/decks are returned. */
  level?: VocabLevel;
}): Promise<LevelsTabHome> {
  const empty: LevelsTabHome = {
    empty: true,
    needs_starting_level: true,
    starting_level: 'A1',
    path_deck_key: null,
    path_topic_title: null,
    path_deck_title: null,
    say_count: 0,
    understand_count: 0,
    pace: 'normal',
    pace_line: paceLineAr('normal'),
    levels: [],
    topics: [],
    decks: [],
    ...(opts.level ? { level: opts.level } : {}),
  };
  if (!mongoConfigured()) return empty;
  await connectMongo();

  const target_lang = opts.targetLang ?? 'pt-PT';
  const now = opts.now ?? new Date();
  const band = opts.level;

  const { startingRaw, paceRaw } = await readPractice(opts.user_id);
  const hasExplicitStart =
    startingRaw === 'A1' || startingRaw === 'A2' || startingRaw === 'B1';
  const needs_starting_level = !hasExplicitStart;
  const starting_level = normalizeStartingLevel(startingRaw ?? 'A1');
  const pace = normalizePracticePace(paceRaw);

  // Path skeleton (all bands) — lean projection only.
  const leanAll = (await V2OfficialDeckModel()
    .find({
      target_lang,
      tab: LEVELS_TAB,
      status: 'published',
      level: { $in: LEVEL_ORDER },
    })
    .select({
      key: 1,
      level: 1,
      topic_id: 1,
      topic_order: 1,
      deck_order: 1,
      item_ids: 1,
    })
    .lean()) as LeanPathDoc[];

  const pathInput = pathFromLean(leanAll);
  if (!pathInput.length) {
    return {
      ...empty,
      needs_starting_level,
      starting_level,
      pace,
      pace_line: paceLineAr(pace),
    };
  }

  const levelFilter = band
    ? { level: band }
    : { level: { $in: LEVEL_ORDER } };

  const deckDocs = await V2OfficialDeckModel()
    .find({
      target_lang,
      tab: LEVELS_TAB,
      status: 'published',
      ...levelFilter,
    })
    .lean();

  type Meta = {
    deck_id: string;
    key: string;
    level: VocabLevel;
    topic_id: string;
    topic_order: number;
    deck_order: number;
    topic_title: Record<string, string>;
    title_tl: string;
    title_ar: string;
    item_ids: string[];
  };
  const metas: Meta[] = [];
  const deckIds: string[] = [];

  for (const d of deckDocs) {
    const level = (String(d.level ?? 'A1') as VocabLevel) || 'A1';
    if (level !== 'A1' && level !== 'A2' && level !== 'B1') continue;
    const key = String(d.key ?? '');
    if (!isSmallLevelsKey(key)) continue;
    const deck_id = String(d._id);
    deckIds.push(deck_id);
    const item_ids: string[] = Array.isArray(d.item_ids)
      ? d.item_ids.map(String)
      : [];
    const titleMap = (d.title ?? {}) as Record<string, string>;
    const topicMap = (d.topic_title ?? {}) as Record<string, string>;
    const titles = titleFromMap(
      titleMap,
      String(d.title_tl || d.title_ar || key),
    );
    metas.push({
      deck_id,
      key,
      level,
      topic_id: String(d.topic_id ?? key.replace(/\.d\d+$/, '')),
      topic_order: Number(d.topic_order ?? 0),
      deck_order: Number(d.deck_order ?? 0),
      topic_title: topicMap,
      title_tl: titles.title_tl || String(d.title_tl ?? key),
      title_ar: titles.title_ar || String(d.title_ar ?? key),
      item_ids,
    });
  }

  // One bulk upsert instead of await-per-deck.
  await ensureOfficialDecksForUser(opts.user_id, deckIds);

  const pathItemIds = pathInput.flatMap((d) => d.item_ids);
  const bandItemIds = metas.flatMap((m) => m.item_ids);
  const { stateById, progress, itemStates } = await loadProgress(
    opts.user_id,
    // States for path unlock + this band’s learned/due.
    [...new Set([...pathItemIds, ...bandItemIds])],
  );

  const todayLocal = userLocalDate('Africa/Cairo');
  const { says: say_count, understands: understand_count } =
    countHomeNumbers(
      // Counts: when loading one band, still report global from path items.
      itemStates.filter((s) => pathItemIds.includes(s.item_id)),
      { today: todayLocal, now },
    );

  const path_deck_key = currentPathDeckKey(
    pathInput,
    starting_level,
    progress,
  );

  const decks: LevelsDeckRow[] = [];
  for (const m of sortPathDecks(
    metas.map((x) => ({
      key: x.key,
      level: x.level,
      topic_id: x.topic_id,
      topic_order: x.topic_order,
      deck_order: x.deck_order,
      item_ids: x.item_ids,
    })),
  )) {
    const meta = metas.find((x) => x.key === m.key)!;
    let learned = 0;
    let due_today = 0;
    for (const id of meta.item_ids) {
      const st = stateById.get(id);
      const p = itemProgress(
        st
          ? {
              stage: stageOf(st),
              stage_at: (st.stage_at as string | null) ?? null,
              card: (st.card as { dueAt?: string | null }) ?? null,
            }
          : null,
        'produce',
        todayLocal,
        now,
      );
      // «درستها» = studied (stage ≥ 2); field name kept for API compat.
      if (p.studied) learned += 1;
      if (p.due) due_today += 1;
    }
    decks.push({
      key: meta.key,
      deck_id: meta.deck_id,
      deck_ref: `official:${meta.deck_id}`,
      level: meta.level,
      topic_id: meta.topic_id,
      topic_order: meta.topic_order,
      deck_order: meta.deck_order,
      title_tl: meta.title_tl,
      title_ar: meta.title_ar,
      total: meta.item_ids.length,
      learned,
      due_today,
      locked: isPathLocked(
        meta.key,
        pathInput,
        starting_level,
        progress,
      ),
      is_current: meta.key === path_deck_key,
      image_url: null,
      preview_image_urls: [],
    });
  }

  const byLevel = new Map<VocabLevel, Map<string, LevelsTopicSection>>();
  for (const level of LEVEL_ORDER) {
    byLevel.set(level, new Map());
  }
  for (const row of decks) {
    const meta = metas.find((m) => m.key === row.key)!;
    const topicMap = byLevel.get(row.level)!;
    let topic = topicMap.get(row.topic_id);
    if (!topic) {
      const t = titleFromMap(meta.topic_title, row.topic_id);
      topic = {
        id: row.topic_id,
        level: row.level,
        order: row.topic_order,
        title_tl: t.title_tl,
        title_ar: t.title_ar,
        decks: [],
      };
      topicMap.set(row.topic_id, topic);
    }
    topic.decks.push(row);
  }

  const levels: LevelsLevelSection[] = [];
  for (const level of LEVEL_ORDER) {
    if (band && level !== band) continue;
    const topics = [...(byLevel.get(level)?.values() ?? [])].sort(
      (a, b) => a.order - b.order,
    );
    for (const t of topics) {
      t.decks.sort((a, b) => a.deck_order - b.deck_order);
    }
    if (topics.length) levels.push({ level, topics });
  }

  const pathLean = path_deck_key
    ? leanAll.find((d) => String(d.key) === path_deck_key)
    : null;
  const pathMetaRow = path_deck_key
    ? metas.find((m) => m.key === path_deck_key)
    : null;

  return {
    empty: decks.length === 0,
    needs_starting_level,
    starting_level,
    path_deck_key,
    path_topic_title: pathMetaRow
      ? titleFromMap(pathMetaRow.topic_title, pathMetaRow.topic_id).title_ar
      : null,
    path_deck_title: pathMetaRow?.title_ar ?? null,
    say_count,
    understand_count,
    pace,
    pace_line: paceLineAr(pace),
    levels,
    topics: levels.flatMap((ls) => ls.topics),
    decks,
    ...(band ? { level: band } : {}),
    // silence unused when band-only and path deck is another band
    ...(pathLean && !pathMetaRow ? {} : {}),
  };
}

export async function setLevelsStartingLevel(opts: {
  user_id: string;
  level: VocabLevel;
}): Promise<VocabLevel> {
  const level = normalizeStartingLevel(opts.level);
  if (!mongoConfigured()) return level;
  try {
    const db = await getAuthDb();
    const existing = await findV2UserDoc(db, opts.user_id);
    const practice = {
      ...((existing?.practice as object) ?? {}),
      levels_starting_level: level,
    };
    await updateV2UserDoc(db, opts.user_id, { practice });
  } catch {
    // Auth DB unavailable — return normalized level without persist.
  }
  return level;
}
