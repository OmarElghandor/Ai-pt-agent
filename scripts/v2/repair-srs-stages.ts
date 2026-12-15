/**
 * Replay answer log → repair stage / stage_at / first_* / graduation (24 §2.4).
 *
 *   npx tsx --env-file=.env scripts/v2/repair-srs-stages.ts
 *   npx tsx --env-file=.env scripts/v2/repair-srs-stages.ts --user=USER_ID
 *   npx tsx --env-file=.env scripts/v2/repair-srs-stages.ts --apply --i-approve-write
 *
 * Write mode requires Omar's --i-approve-write flag. Intervals / dueAt unchanged.
 */
import { connectMongo, mongoConfigured } from '../../lib/mongo';
import {
  V2AnswersModel,
  V2ItemStateModel,
} from '../../lib/v2/mongo/models';
import { coreLessonItemIds } from '../../lib/v2/progress/coreLessonIds';
import { isDeckOnlyItem } from '../../lib/v2/progress/deckOnly';
import {
  answerDocToReplay,
  compareRepair,
  formatTransitionCounts,
  replayItemStages,
  tallyStageTransition,
  type ReplayAnswer,
  type StageTransitionCount,
} from '../../lib/v2/progress/repairStages';
import type { ItemState } from '../../lib/v2/progress/types';
import { invalidateMeSummary } from '../../lib/v2/progress/summary';

function docToState(doc: Record<string, unknown>): ItemState {
  const card = (doc.card ?? {}) as Record<string, unknown>;
  const levels = (doc.levels ?? {}) as Record<string, number>;
  return {
    user_id: String(doc.user_id),
    item_id: String(doc.item_id),
    target_lang: String(doc.target_lang ?? 'pt-PT'),
    introducedDay: Number(doc.introducedDay ?? 1),
    usedCorrectlyIn: Array.isArray(doc.usedCorrectlyIn)
      ? (doc.usedCorrectlyIn as string[])
      : [],
    levels: {
      heard: Number(levels.heard ?? 0),
      understood: Number(levels.understood ?? 0),
      said: Number(levels.said ?? 0),
      used: Number(levels.used ?? 0),
    },
    skills: {},
    card: {
      interval: Number(card.interval ?? 0),
      dueAt: card.dueAt
        ? new Date(card.dueAt as string | Date).toISOString()
        : null,
      masteryLevel: card.masteryLevel === 'mastered' ? 'mastered' : 'learning',
      consecutiveCorrect: Number(card.consecutiveCorrect ?? 0),
      face: String(card.face ?? 'recognize'),
      knowCheckDueAt: card.knowCheckDueAt
        ? new Date(card.knowCheckDueAt as string | Date).toISOString()
        : null,
    },
    lastImplicitReviewLocalDate: null,
    weakToolIds: [],
    stage: ([1, 2, 3, 4].includes(Number(doc.stage))
      ? Number(doc.stage)
      : 1) as 1 | 2 | 3 | 4,
    stage_at: (doc.stage_at as string | null) ?? null,
    stage_answer_id: (doc.stage_answer_id as string | null) ?? null,
    first_recognition_at: (doc.first_recognition_at as string | null) ?? null,
    first_recall_at: (doc.first_recall_at as string | null) ?? null,
  };
}

async function loadAnswersForUser(userId: string): Promise<ReplayAnswer[]> {
  const docs = await V2AnswersModel()
    .find({ user_id: userId })
    .sort({ local_date: 1, createdAt: 1 })
    .lean();
  return docs.map((d) =>
    answerDocToReplay(d as unknown as Record<string, unknown>),
  );
}

async function repairUser(opts: {
  userId: string;
  apply: boolean;
  coreIds: ReadonlySet<string>;
}): Promise<{
  user_id: string;
  items: number;
  changed: number;
  transitions: StageTransitionCount;
  due_mismatches: number;
}> {
  const answers = await loadAnswersForUser(opts.userId);
  const byItem = new Map<string, ReplayAnswer[]>();
  for (const a of answers) {
    for (const id of a.item_ids) {
      const list = byItem.get(id) ?? [];
      list.push(a);
      byItem.set(id, list);
    }
  }

  const states = await V2ItemStateModel()
    .find({ user_id: opts.userId })
    .lean();
  const stateById = new Map(
    states.map((d) => {
      const st = docToState(d as unknown as Record<string, unknown>);
      return [st.item_id, st] as const;
    }),
  );

  // Also repair items that only appear in the log.
  for (const id of byItem.keys()) {
    if (!stateById.has(id)) {
      stateById.set(
        id,
        docToState({
          user_id: opts.userId,
          item_id: id,
          introducedDay: 1,
          card: {},
          levels: {},
          stage: 1,
        }),
      );
    }
  }

  const transitions: StageTransitionCount = {};
  let changed = 0;
  let due_mismatches = 0;

  for (const [item_id, before] of stateById) {
    const itemAnswers = byItem.get(item_id) ?? [];
    if (!itemAnswers.length && (before.stage ?? 1) === 1 && !before.stage_at) {
      continue;
    }
    const deckOnly = isDeckOnlyItem(item_id, opts.coreIds);
    const after = replayItemStages({
      user_id: opts.userId,
      item_id,
      introducedDay: before.introducedDay,
      answers: itemAnswers,
      deckOnly,
      preserve: {
        interval: before.card.interval,
        dueAt: before.card.dueAt,
        masteryLevel: before.card.masteryLevel,
        consecutiveCorrect: before.card.consecutiveCorrect,
        face: before.card.face,
        knowCheckDueAt: before.card.knowCheckDueAt,
      },
    });
    const diff = compareRepair(before, after);
    if (!diff.dueAt_unchanged || !diff.interval_unchanged) {
      due_mismatches += 1;
    }
    if (!diff.changed) continue;
    changed += 1;
    tallyStageTransition(transitions, diff.before_stage, diff.after_stage);

    if (opts.apply) {
      // Dotted card paths only — whole `card` + `card.masteryLevel` conflicts.
      await V2ItemStateModel().updateOne(
        { user_id: opts.userId, item_id },
        {
          $set: {
            stage: after.stage ?? 1,
            stage_at: after.stage_at ?? null,
            stage_answer_id: after.stage_answer_id ?? null,
            first_recognition_at: after.first_recognition_at ?? null,
            first_recall_at: after.first_recall_at ?? null,
            usedCorrectlyIn: after.usedCorrectlyIn,
            'card.masteryLevel': after.card.masteryLevel,
            // Never write interval / dueAt.
          },
          $setOnInsert: {
            user_id: opts.userId,
            item_id,
            target_lang: before.target_lang,
            introducedDay: before.introducedDay,
            levels: before.levels,
            skills: {},
            'card.interval': before.card.interval,
            'card.dueAt': before.card.dueAt,
            'card.consecutiveCorrect': before.card.consecutiveCorrect,
            'card.face': before.card.face,
            'card.knowCheckDueAt': before.card.knowCheckDueAt,
            lastImplicitReviewLocalDate: null,
            weakToolIds: [],
          },
        },
        { upsert: true },
      );
    }
  }

  if (opts.apply) {
    invalidateMeSummary(opts.userId);
  }

  return {
    user_id: opts.userId,
    items: stateById.size,
    changed,
    transitions,
    due_mismatches,
  };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const approved = process.argv.includes('--i-approve-write');
  const userArg = process.argv.find((a) => a.startsWith('--user='));
  const userFilter = userArg ? userArg.slice('--user='.length) : null;

  if (apply && !approved) {
    console.error(
      'Refusing write: pass --i-approve-write with --apply (Omar approval).',
    );
    process.exit(1);
  }
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  await connectMongo();

  const coreIds = coreLessonItemIds();
  let userIds: string[];
  if (userFilter) {
    userIds = [userFilter];
  } else {
    userIds = (
      await V2ItemStateModel().distinct('user_id')
    ).map(String);
  }

  console.log(
    JSON.stringify({
      mode: apply ? 'write' : 'dry-run',
      users: userIds.length,
    }),
  );

  for (const userId of userIds) {
    const report = await repairUser({
      userId,
      apply,
      coreIds,
    });
    console.log(
      JSON.stringify({
        ...report,
        transitions_line: formatTransitionCounts(report.transitions),
      }),
    );
  }
}

main()
  .then(async () => {
    const mongoose = await import('mongoose');
    await mongoose.default.disconnect().catch(() => undefined);
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
