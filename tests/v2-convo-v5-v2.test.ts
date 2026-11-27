import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  answersPausedPendingPoint,
  buildReopenFromPending,
  createTutorThread,
  goalsFromIds,
  isReturnToMainRequest,
  messageAnswersPending,
  normalizeThreadStack,
  popSideThread,
  pushOrReplaceSideThread,
  setThreadPendingPoint,
} from '@/lib/v2/convo/tutor/threadStack';
import type { ConvoSession } from '@/lib/v2/convo/session';
import { MemoryConvoSessionStore } from '@/lib/v2/convo/session';
import { FREE_TALK_PERSONA_ID } from '@/lib/v2/convo/tutor/types';

function bareSession(partial?: Partial<ConvoSession>): ConvoSession {
  const now = new Date().toISOString();
  return {
    id: 'sess-v5-v2',
    user_id: 'u1',
    module: 'free',
    pack_id: 'free.direcoes',
    topic_id: 'direcoes',
    character_id: FREE_TALK_PERSONA_ID,
    thread_index: 0,
    free_step: { kind: 'open' },
    threads_done: [],
    last_line_id: null,
    goals: [],
    current_goal: null,
    turns_on_goal: 0,
    scene: null,
    lesson_day: null,
    topic_locked: true,
    learner_level: 18,
    teaching_mode: false,
    teach_shown_for: null,
    goal_tier: 'core',
    assisted: false,
    off_topic_streak: 0,
    paused_for_pack_id: null,
    rungs: {},
    help_ladder: { question_id: null, step: 0, attempts: 0 },
    current_group: 1,
    candidate_history: [],
    last_exchanges: [],
    pending_question: null,
    pending_frame: null,
    facts: [],
    suggested_words: [],
    status: 'open',
    phase: 'teaching',
    correct_streak: 0,
    struggled: {},
    said_once: {},
    coach_recent_ids: [],
    recap_done_ids: [],
    survival_used: 0,
    learner_lines: [],
    recasts: [],
    coach_phrase: null,
    open_turns: 0,
    open_fallbacks: 0,
    threads: [],
    active_thread: 0,
    explained: [],
    persona_id: FREE_TALK_PERSONA_ID,
    created_at: now,
    updated_at: now,
    ...partial,
  };
}

describe('conversations v5 V2 · thread stack', () => {
  it('detects نرجع / كمّل as return-to-main', () => {
    assert.equal(isReturnToMainRequest('نرجع'), true);
    assert.equal(isReturnToMainRequest('طيب كمّل'), true);
    assert.equal(isReturnToMainRequest('كمل الاتجاهات'), true);
    assert.equal(isReturnToMainRequest('عايز أتعلم الاتجاهات'), false);
  });

  it('push side thread, answer old pending → pops back with reopen template', () => {
    const session = bareSession({
      threads: [
        createTutorThread({
          type: 'topic',
          topic_slug: 'direcoes',
          title: 'Direções',
          goals: goalsFromIds(['dir.direita', 'dir.esquerda']),
          pending_point: {
            tl: 'O café é à direita ou à esquerda?',
            eg: 'كنا عند المحطة',
            goal_id: 'dir.direita',
          },
        }),
      ],
      active_thread: 0,
    });

    const side = createTutorThread({
      type: 'howto',
      topic_slug: 'howto-preco',
      title: 'Quanto custa?',
      goals: goalsFromIds(['howto.1']),
    });
    assert.equal(pushOrReplaceSideThread(session, side), 'pushed');
    assert.equal(session.threads.length, 2);
    assert.equal(session.active_thread, 1);
    assert.ok(session.threads[0]!.pending_point?.tl.includes('direita'));

    assert.equal(
      answersPausedPendingPoint(
        session,
        'O café é à direita',
      ),
      true,
    );

    const popped = popSideThread(session);
    assert.ok(popped);
    assert.equal(session.threads.length, 1);
    assert.equal(session.active_thread, 0);
    assert.equal(popped.main.topic_slug, 'direcoes');
    assert.match(popped.reopen.eg, /نرجع/);
    assert.match(popped.reopen.tl, /direita|esquerda/i);
  });

  it('a third request replaces the side thread (stack never > 2)', () => {
    const session = bareSession({
      threads: [
        createTutorThread({
          type: 'topic',
          topic_slug: 'direcoes',
          title: 'Direções',
          goals: goalsFromIds(['dir.direita']),
          pending_point: { tl: 'Onde é o café?' },
        }),
      ],
    });
    pushOrReplaceSideThread(
      session,
      createTutorThread({
        type: 'howto',
        topic_slug: 'howto-a',
        title: 'A',
        goals: goalsFromIds(['a']),
      }),
    );
    assert.equal(session.threads[1]!.topic_slug, 'howto-a');

    const replaced = pushOrReplaceSideThread(
      session,
      createTutorThread({
        type: 'rule',
        topic_slug: 'rule-estar',
        title: 'estar',
        goals: goalsFromIds(['estar.pres']),
      }),
    );
    assert.equal(replaced, 'replaced');
    assert.equal(session.threads.length, 2);
    assert.equal(session.threads[0]!.topic_slug, 'direcoes');
    assert.equal(session.threads[1]!.topic_slug, 'rule-estar');
    assert.equal(session.active_thread, 1);
    // Main pending never lost.
    assert.equal(session.threads[0]!.pending_point?.tl, 'Onde é o café?');
  });

  it('resume after save/load restores both threads (Memory store)', async () => {
    const store = new MemoryConvoSessionStore();
    const session = bareSession({
      id: 'resume-stack',
      threads: [
        createTutorThread({
          type: 'topic',
          topic_slug: 'direcoes',
          title: 'Direções',
          goals: goalsFromIds(['dir.direita', 'dir.esquerda']),
          pending_point: { tl: 'O café é à direita?' },
        }),
        createTutorThread({
          type: 'howto',
          topic_slug: 'howto-preco',
          title: 'Preço',
          goals: goalsFromIds(['howto.1'], 'try'),
        }),
      ],
      active_thread: 1,
      explained: ['item.direita'],
    });
    setThreadPendingPoint(session, {
      tl: 'Quanto custa isto?',
      goal_id: 'howto.1',
    });

    await store.save(session);
    const loaded = await store.findById('resume-stack');
    assert.ok(loaded);
    normalizeThreadStack(loaded);
    assert.equal(loaded.threads.length, 2);
    assert.equal(loaded.active_thread, 1);
    assert.equal(loaded.threads[0]!.pending_point?.tl, 'O café é à direita?');
    assert.equal(loaded.threads[1]!.pending_point?.tl, 'Quanto custa isto?');
    assert.equal(loaded.persona_id, FREE_TALK_PERSONA_ID);
    assert.deepEqual(loaded.explained, ['item.direita']);
  });

  it('buildReopenFromPending uses template + pending point (no model)', () => {
    const thread = createTutorThread({
      type: 'topic',
      topic_slug: 'direcoes',
      title: 'Direções',
      pending_point: {
        tl: 'o café é à direita ou à esquerda?',
        eg: 'كنا بنقول القهوة على اليمين ولا الشمال؟',
      },
    });
    const reopen = buildReopenFromPending(thread);
    assert.match(reopen.eg, /نرجع/);
    assert.match(reopen.eg, /اليمين|كنا/);
    assert.match(reopen.tl, /direita|esquerda/i);
  });

  it('messageAnswersPending matches content words', () => {
    assert.equal(
      messageAnswersPending(
        'O café é à direita',
        'O café é à direita ou à esquerda?',
      ),
      true,
    );
    assert.equal(
      messageAnswersPending('Olá tudo bem?', 'O café é à direita?'),
      false,
    );
  });
});
