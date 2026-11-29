import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findBrazilianLeak } from '@/lib/v2/convo/output/checks';
import { loadAuthoredTopicBank } from '@/lib/v2/convo/goals/loadTopicBank';
import { capitalizeLearnerName } from '@/lib/v2/convo/free/opening';
import { reduceFreeTalkStream } from '@/components/v2/convo/freeTalkStreamReduce';
import {
  isSceneScriptBank,
  isTutorUsableTeach,
  resolveTutorGoalBank,
  stubDirectionsFirstGoals,
} from '@/lib/v2/convo/tutor/bankForTutor';
import { buildTutorPrompt } from '@/lib/v2/convo/tutor/buildTutorPrompt';
import {
  isExactLearnerEcho,
  parseTutorSegments,
  visibleTutorStreamText,
} from '@/lib/v2/convo/tutor/parseSegments';
import { resetMemoryGoalBanks } from '@/lib/v2/convo/goals/generate';
import { findWrongTableVerbForm } from '@/lib/v2/convo/tutor/plannerChecks';

describe('v5 live fix · bank policy', () => {
  it('topic-direcoes authored bank is a scene script', () => {
    const bank = loadAuthoredTopicBank('direcoes');
    assert.ok(bank);
    assert.equal(isSceneScriptBank(bank), true);
  });

  it('Inês house teach is not tutor-usable', () => {
    const bank = loadAuthoredTopicBank('direcoes');
    const g = bank!.goals.find((x) => x.id === 'dir.metro');
    assert.ok(g?.teach?.tl?.includes('casa'));
    assert.equal(isTutorUsableTeach(g!), false);
  });

  it('estação is not a wrong form of estar; estao is', () => {
    assert.equal(findWrongTableVerbForm('A estação fica perto.'), null);
    assert.ok(findWrongTableVerbForm('Eu estao bem.'));
  });

  it('scene-script bank is replaced by planner/stub (direita first in test stub)', async () => {
    resetMemoryGoalBanks();
    const bank = await resolveTutorGoalBank({
      topicId: 'direcoes',
      topicLabel: 'Direções',
      generator: async (input) => stubDirectionsFirstGoals(input),
    });
    assert.ok(bank);
    assert.equal(isSceneScriptBank(bank), false);
    assert.ok(
      /direita/i.test(bank!.goals[0]!.teach?.tl ?? ''),
      `first teach=${bank!.goals[0]!.teach?.tl}`,
    );
    assert.ok(
      /esquerda/i.test(bank!.goals[1]!.teach?.tl ?? ''),
      `second teach=${bank!.goals[1]!.teach?.tl}`,
    );
  });
});

describe('v5 live fix · try question / no جرّب تقولها', () => {
  it('usable teach keep + ask_tl is the try shape', () => {
    const goal = {
      id: 'g1',
      intent_eg: 'x',
      examples_tl: ['à direita'],
      keywords: ['direita'],
      ask_tl: 'O café é à direita?',
      help: { frame_tl: 'É à ___.', eg: 'يمين', chips: ['à direita'] },
      teach: {
        tl: 'à direita 👉',
        ar: 'على اليمين',
        meaning_eg: 'à direita = على اليمين',
      },
    };
    assert.equal(isTutorUsableTeach(goal), true);
    assert.match(goal.ask_tl!, /\?$/);
    assert.notEqual(goal.ask_tl, goal.teach.tl);
  });
});

describe('v5 live fix · segment guards', () => {
  it('Que bacana is Brazilian', () => {
    assert.equal(findBrazilianLeak('Que bacana!'), 'bacana');
  });

  it('exact 3+ word echo is flagged; recast passes', () => {
    const learner = 'o cafe e a direita';
    assert.equal(isExactLearnerEcho('o cafe e a direita', learner), true);
    assert.equal(
      isExactLearnerEcho('Isso, à direita!', 'a direita'),
      false,
    );
    assert.equal(
      isExactLearnerEcho('Isso, à direita!', 'o cafe e a direita'),
      false,
    );
    // Short learner lines never flag.
    assert.equal(isExactLearnerEcho('ok', 'ok'), false);
  });

  it('parseTutorSegments regenerates on echo and bacana', () => {
    const echo = parseTutorSegments(
      'EG: تمام\nPT: o cafe e a direita\nAR: حسنا\nGOALS: -',
      { learnerAnswer: 'o cafe e a direita' },
    );
    assert.equal(echo.decision, 'regenerate');
    assert.match(echo.regenerateReason ?? '', /echo/i);

    const br = parseTutorSegments(
      'EG: تمام\nPT: Que bacana, não?\nAR: حسنا\nGOALS: -',
    );
    assert.equal(br.decision, 'regenerate');
    assert.match(br.regenerateReason ?? '', /Brazilian/i);
  });
});

describe('v5 live fix · stream', () => {
  it('visibleTutorStreamText never leaves a bare EG label', () => {
    assert.equal(visibleTutorStreamText('EG:').includes('EG'), false);
    const v = visibleTutorStreamText('EG: أهلا\nPT: Olá?');
    assert.ok(!/^EG/i.test(v));
    assert.match(v, /Olá|أهلا/);
  });

  it('final bubble_ar replaces stream bubble; empty segments dropped', () => {
    let state = {
      bubbles: [] as import('@/components/v2/convo/types').TalkBubble[],
      streamBubbleId: null as string | null,
      correctionIndex: 0,
    };
    state = reduceFreeTalkStream(state, {
      type: 'reaction_delta',
      text: 'EG',
    });
    assert.ok(state.streamBubbleId);
    state = reduceFreeTalkStream(state, {
      type: 'bubble_ar',
      ar: '',
      pt: 'Olá?',
      segments: [
        { type: 'eg', text: 'أهلا' },
        { type: 'eg', text: '   ' },
        { type: 'tl', text: 'Olá?' },
      ],
    });
    assert.equal(state.streamBubbleId, null);
    assert.equal(state.bubbles.length, 1);
    const b = state.bubbles[0]!;
    assert.equal(b.role, 'character');
    if (b.role === 'character') {
      assert.equal(b.final, true);
      assert.equal(b.segments?.length, 2);
      assert.ok(b.segments!.every((s) => s.text.trim()));
    }
  });
});

describe('v5 live fix · persona / name', () => {
  it('capitalises learner name', () => {
    assert.equal(capitalizeLearnerName('omar'), 'Omar');
  });

  it('PERSONA includes learner gender and Nour feminine self-forms', () => {
    const built = buildTutorPrompt({
      personaJson: '{"id":"nour"}',
      topicTitle: 'Direções',
      eventLine: 'hi',
      nowLine: 'chat',
      lastExchanges: [],
      learnerAnswer: 'oi',
      learnerGender: 'f',
    });
    const persona = built.parts.find((p) => p.label === 'PERSONA')!.text;
    assert.match(persona, /إنتي/);
    assert.match(persona, /obrigada|feminine|female/i);
    assert.match(persona, /Nour.*female|female.*Nour|Nour \(you\) is female/i);
    assert.match(persona, /Never write the next teach|code appends/i);
  });
});
