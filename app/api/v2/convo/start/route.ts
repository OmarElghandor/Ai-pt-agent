import { NextResponse } from 'next/server';
import {
  getCurrentV2User,
  getCurrentV2UserId,
  learnerGenderFromUser,
} from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import {
  ensureConvoPackReady,
  resolveConvoItemSurfacesForPack,
} from '@/lib/v2/convo/pack';
import {
  freeTopicById,
  freeTopicIdForPack,
  loadTopicsFile,
} from '@/lib/v2/convo/topics';
import {
  MongoConvoSessionStore,
  resolveFreeGoalBank,
  startConvoSession,
  startFreeConvoSession,
} from '@/lib/v2/convo/session';
import { checklistGoals } from '@/lib/v2/convo/goals';

export const runtime = 'nodejs';
/** Generation runs in the worker; start returns preparing immediately (P3). */
export const maxDuration = 60;

/**
 * Start or resume a conversation (09 §10).
 * Lesson pack: { pack_id, session_id? }
 * Role-play scene: { module: 'free', topic_id: 'cena-*', session_id? }
 * Retired v3–v5 free-talk topics return 400 (use /api/v2/chat/*).
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }

  const user = await getCurrentV2User();
  const userId = user?.id ?? (await getCurrentV2UserId());
  if (!userId || !user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const { aiConsentMissingResponse } = await import('@/lib/v2/auth/aiConsent');
  const consentBlock = aiConsentMissingResponse(user);
  if (consentBlock) return consentBlock;
  const learnerGender = learnerGenderFromUser(user);
  const learnerName = user?.name?.trim().split(/\s+/)[0] ?? null;

  const body = (await req.json().catch(() => null)) as {
    pack_id?: string;
    session_id?: string;
    module?: 'lesson' | 'free';
    topic_id?: string;
  } | null;

  const store = new MongoConvoSessionStore();

  if (body?.module === 'free' || body?.topic_id) {
    const topicId = body?.topic_id?.trim();
    if (!topicId) {
      return NextResponse.json({ error: 'topic_id required' }, { status: 400 });
    }
    if (!topicId.startsWith('cena-')) {
      return NextResponse.json(
        { error: 'retired_free_talk_use_chat' },
        { status: 400 },
      );
    }
    try {
      const topic = freeTopicById(topicId);
      if (!topic) {
        return NextResponse.json(
          { error: `unknown topic ${topicId}` },
          { status: 400 },
        );
      }
      const { guardPaidCall, recordUsageSuccess } = await import(
        '@/lib/v2/usage/counters'
      );
      let usageUser = user;
      if (!body?.session_id) {
        const usageGate = await guardPaidCall(user, req, 'roleplay_calls');
        if (usageGate.blocked) return usageGate.blocked;
        usageUser = usageGate.user;
      }
      const result = await startFreeConvoSession({
        userId,
        topicId,
        store,
        topic,
        ...(body?.session_id ? { sessionId: body.session_id } : {}),
        learnerName,
        learnerGender,
      });

      if (!result.resumed) {
        await recordUsageSuccess(usageUser, 'roleplay_calls');
      }

      const bank = resolveFreeGoalBank({
        topic,
        lessonDay: result.session.lesson_day,
        timeOfDay: result.session.scene?.time_of_day,
      });
      const title_tl = bank?.title_tl?.trim() || topic.title_tl;
      const title_ar = bank?.title_ar?.trim() || topic.title_ar;
      const sceneMission =
        bank?.kind === 'scene'
          ? (() => {
              const currentDef = bank.goals.find(
                (g) => g.id === result.session.current_goal,
              );
              return {
                intro_eg: bank.intro_eg?.trim() || '',
                goals: checklistGoals(bank, result.session.goals).map((g) => ({
                  id: g.id,
                  label_eg: g.label_eg?.trim() || g.intent_eg || g.id,
                })),
                current_goal: result.session.current_goal,
                hint_words: currentDef?.hint_words?.trim() || '',
                done_ids: result.session.goals
                  .filter(
                    (g) => g.status === 'done' || g.status === 'assisted',
                  )
                  .map((g) => g.id),
                skipped_ids: result.session.goals
                  .filter((g) => g.status === 'skipped')
                  .map((g) => g.id),
              };
            })()
          : null;

      return NextResponse.json({
        session_id: result.session.id,
        module: 'free',
        topic_id: topic.id,
        title_tl,
        title_ar,
        pack_id: result.session.pack_id,
        resumed: result.resumed,
        opening: result.opening,
        ...(result.reopening ? { reopening: result.reopening } : {}),
        pending_tl:
          result.reopening?.pending_tl ?? result.opening.character.tl,
        current_frame: result.session.pending_frame
          ? {
              tl: result.session.pending_frame.tl,
              eg: result.session.pending_frame.eg,
              chips: result.session.pending_frame.chips,
            }
          : null,
        warm_lines: [],
        open_mode: false,
        lesson_day: result.session.lesson_day ?? null,
        session: {
          id: result.session.id,
          module: result.session.module,
          topic_id: result.session.topic_id,
          rungs: result.session.rungs,
          phase: result.session.phase,
          status: result.session.status,
          help_ladder: result.session.help_ladder,
          current_group: result.session.current_group,
          pending_question: result.session.pending_question,
          struggled: result.session.struggled,
          said_once: result.session.said_once,
          survival_used: result.session.survival_used,
          suggested_words: result.session.suggested_words,
          facts: result.session.facts,
          free_step: result.session.free_step,
          character_id: result.session.character_id,
          lesson_day: result.session.lesson_day ?? null,
        },
        character_id: result.session.character_id ?? topic.character_id,
        ...(sceneMission ? { scene_mission: sceneMission } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'start failed';
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  const packId = body?.pack_id?.trim();
  if (!packId) {
    return NextResponse.json({ error: 'pack_id required' }, { status: 400 });
  }

  try {
    const ensured = await ensureConvoPackReady(packId);
    if (!ensured.ok) {
      if (ensured.code === 'preparing') {
        return NextResponse.json(
          {
            status: 'preparing',
            job_id: ensured.job_id,
            readiness: ensured.readiness,
            pack_id: packId,
            day: ensured.readiness.day,
            error_eg: ensured.message_eg,
          },
          { status: 202 },
        );
      }
      const status =
        ensured.code === 'needs_review'
          ? 409
          : ensured.code === 'pack_unusable'
            ? 422
            : ensured.code === 'no_published_lesson'
              ? 404
              : 503;
      return NextResponse.json(
        {
          error: ensured.message,
          error_eg: ensured.message_eg,
          code: ensured.code,
          ...(ensured.code === 'needs_review'
            ? { status: 'needs_review' }
            : {}),
          ...(ensured.code === 'pack_unusable'
            ? { status: 'pack_unusable' }
            : {}),
        },
        { status },
      );
    }
    const pack = ensured.pack;
    const surfaces = await resolveConvoItemSurfacesForPack(packId);
    const result = await startConvoSession({
      userId,
      pack,
      store,
      ...(body?.session_id ? { sessionId: body.session_id } : {}),
    });
    const topic = loadTopicsFile()
      .themes.flatMap((th) => th.topics)
      .find((t) => t.pack_id === pack.pack_id);
    const titleTl = topic?.title_tl ?? pack.scene.place;
    const titleAr = topic?.title_ar ?? '';
    return NextResponse.json({
      session_id: result.session.id,
      module: 'lesson',
      pack_id: pack.pack_id,
      day: pack.day,
      title_tl: titleTl,
      title_ar: titleAr,
      group_count: pack.groups.length,
      resumed: result.resumed,
      generated: ensured.generated,
      opening: result.opening,
      ...(result.reopening ? { reopening: result.reopening } : {}),
      session: {
        id: result.session.id,
        module: result.session.module,
        rungs: result.session.rungs,
        phase: result.session.phase,
        status: result.session.status,
        help_ladder: result.session.help_ladder,
        current_group: result.session.current_group,
        pending_question: result.session.pending_question,
        struggled: result.session.struggled,
        said_once: result.session.said_once,
        survival_used: result.session.survival_used,
      },
      visual: pack.visual,
      character_id: pack.scene.character_id,
      item_surfaces: surfaces,
      bridge_tl: pack.bridge?.tl ?? '',
      free_topic_id: freeTopicIdForPack(pack.pack_id),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'start failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
