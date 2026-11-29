import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GOAL_BANK_CACHE_VERSION,
  memoryCacheKey,
  resetMemoryGoalBanks,
  stubGenerateGoals,
} from '@/lib/v2/convo/goals/generate';
import { checkPlannerGoal } from '@/lib/v2/convo/tutor/plannerChecks';
import { keywordsFromExamples } from '@/lib/v2/convo/goals/keywords';
import type { ConvoGoal } from '@/lib/v2/convo/goals/types';
import {
  capReactionSegments,
  segmentsForExplainTry,
  segmentsForTeachTry,
  segmentsForTryOnly,
  stitchReactionAndPlan,
} from '@/lib/v2/convo/tutor/emitPlanBeat';
import { TUTOR_CHARACTER_RULES } from '@/lib/v2/convo/tutor/characterRules';
import { buildTutorPrompt } from '@/lib/v2/convo/tutor/buildTutorPrompt';
import { parseTutorSegments } from '@/lib/v2/convo/tutor/parseSegments';
import {
  clearPendingTalkTurn,
  recordCorrectUse,
} from '@/lib/v2/convo/tutor/rhythm';
import type { TutorThread } from '@/lib/v2/convo/tutor/threadTypes';
import { goalsFromIds } from '@/lib/v2/convo/tutor/threadStack';
import { detectExplainRequest } from '@/lib/v2/convo/sideChannel/explainRequest';
import { reduceFreeTalkStream } from '@/components/v2/convo/freeTalkStreamReduce';

function sampleGoal(partial?: Partial<ConvoGoal>): ConvoGoal {
  return {
    id: 'direcoes.direita',
    intent_eg: 'يقول على اليمين',
    intent_en: 'say on the right',
    examples_tl: ['à direita', 'É à direita.'],
    keywords: keywordsFromExamples(['à direita']),
    ask_tl: 'O café é à direita?',
    ask_ar: 'المقهى يمين؟',
    help: {
      frame_tl: 'É à ___.',
      eg: 'على اليمين',
      chips: ['à direita'],
    },
    teach: {
      tl: 'à direita 👉',
      ar: 'على اليمين',
      meaning_eg: 'à direita = على اليمين',
    },
    ...partial,
  };
}

describe('v5 roleplay · emitPlanBeat', () => {
  it('teach+try segments come from the plan', () => {
    const segs = segmentsForTeachTry(sampleGoal());
    assert.ok(segs.some((s) => s.type === 'eg' && /direita|يمين/.test(s.text)));
    assert.ok(segs.some((s) => s.type === 'tl' && /direita/.test(s.text)));
    assert.ok(segs.some((s) => s.type === 'tl' && /\?/.test(s.text)));
  });

  it('miss re-ask uses same ask_tl', () => {
    const g = sampleGoal();
    const only = segmentsForTryOnly(g);
    assert.equal(only.length, 1);
    assert.equal(only[0]!.text, g.ask_tl);
  });

  it('stitch caps reaction to 2 then appends plan', () => {
    const reaction = [
      { type: 'eg' as const, text: 'آه تمام' },
      { type: 'tl' as const, text: 'É à direita.' },
      { type: 'tl' as const, text: 'extra should drop' },
    ];
    const plan = segmentsForTryOnly(sampleGoal());
    const stitched = stitchReactionAndPlan(reaction, plan);
    assert.ok(stitched.length <= 3);
    assert.equal(capReactionSegments(reaction).length, 2);
    assert.ok(stitched.at(-1)?.text.includes('?'));
  });

  it('نجرّبها situation always ends with ?', () => {
    const segs = segmentsForExplainTry({
      tryTl: 'Quanto custa a camisola?',
      tryEg: 'اسأل عن السعر',
      sentenceTl: 'Quanto custa isto?',
    });
    assert.ok(segs.some((s) => s.type === 'tl' && /\?/.test(s.text)));
  });
});

describe('v5 roleplay · talk every 2 items done', () => {
  it('schedules pending_talk_turn after 2 items reach done', () => {
    const thread: TutorThread = {
      type: 'topic',
      topic_slug: 'direcoes',
      title: 'Direções',
      goals: goalsFromIds(['a', 'b', 'c'], 'try'),
      plan_pointer: 0,
      nudge_off_plan: 0,
      pending_point: null,
      items_done_since_talk: 0,
    };
    for (const id of ['a', 'b']) {
      const g = thread.goals.find((x) => x.id === id)!;
      g.correct_uses = 1;
      recordCorrectUse(thread, id); // 2nd use → done
    }
    assert.equal(thread.pending_talk_turn, true);
    clearPendingTalkTurn(thread);
    assert.equal(thread.pending_talk_turn, false);
  });
});

describe('v5 roleplay · three failure paths', () => {
  it('ليه à مش a؟ is why explain', () => {
    const req = detectExplainRequest('ليه à مش a؟');
    assert.ok(req);
    assert.equal(req!.kind, 'why');
  });
});

describe('v5 roleplay · PERSONA + parse', () => {
  it('rules ban meta-lesson and Levantine, code owns next beat', () => {
    assert.match(TUTOR_CHARACTER_RULES, /راح/);
    assert.match(TUTOR_CHARACTER_RULES, /كيف/);
    assert.match(TUTOR_CHARACTER_RULES, /Never write the next teach/i);
    assert.match(TUTOR_CHARACTER_RULES, /Vamos aprender/i);
    const built = buildTutorPrompt({
      personaJson: '{"id":"nour"}',
      topicTitle: 'Direções',
      eventLine: 'hi',
      nowLine: 'react only',
      lastExchanges: [],
      learnerAnswer: 'oi',
      learnerGender: 'm',
    });
    assert.match(
      built.parts.find((p) => p.label === 'ANSWER')!.text,
      /Do NOT write the next teach/i,
    );
  });

  it('reaction mode does not require a question', () => {
    const parsed = parseTutorSegments(
      'EG: تمام\nPT: É à direita.\nAR: حسنا\nGOALS: -',
      { mode: 'reaction' },
    );
    assert.equal(parsed.decision, 'ok');
  });
});

describe('v5 roleplay · planner cache version + ask_tl', () => {
  it('memory cache key includes GOAL_BANK_CACHE_VERSION', () => {
    assert.ok(memoryCacheKey('pt-PT', 'direcoes').includes(`v${GOAL_BANK_CACHE_VERSION}`));
  });

  it('stub goals have ask_tl; missing ask fails planner check', () => {
    resetMemoryGoalBanks();
    const goals = stubGenerateGoals({
      topicSlug: 'carros',
      topicLabel: 'carros',
    });
    assert.ok(goals.every((g) => g.ask_tl?.trim()));
    const bad = sampleGoal({ ask_tl: '', ask_ar: '' });
    assert.equal(checkPlannerGoal(bad).ok, false);
    assert.equal(checkPlannerGoal(sampleGoal()).ok, true);
  });
});

describe('v5 roleplay · stream one bubble', () => {
  it('final bubble_ar replaces stream shell', () => {
    let state = {
      bubbles: [] as import('@/components/v2/convo/types').TalkBubble[],
      streamBubbleId: null as string | null,
      correctionIndex: -1,
    };
    state = reduceFreeTalkStream(state, {
      type: 'reaction_delta',
      text: 'EG',
    });
    state = reduceFreeTalkStream(state, {
      type: 'bubble_ar',
      ar: '',
      pt: 'O café é à direita?',
      segments: [
        { type: 'eg', text: 'على اليمين' },
        { type: 'tl', text: 'à direita' },
        { type: 'tl', text: 'O café é à direita?' },
      ],
    });
    assert.equal(state.bubbles.length, 1);
    assert.equal(state.streamBubbleId, null);
  });
});
