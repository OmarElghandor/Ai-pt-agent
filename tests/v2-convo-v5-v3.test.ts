import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ensureGeneratedGoalBankMemory,
  resetMemoryGoalBanks,
  stubGenerateGoals,
  topicSlugFromLabel,
  type GoalGenerator,
} from '@/lib/v2/convo/goals/generate';
import { keywordsFromExamples } from '@/lib/v2/convo/goals/keywords';
import type { ConvoGoal } from '@/lib/v2/convo/goals/types';
import {
  checkPlannerGoal,
  filterPlannerGoals,
  findWrongTableVerbForm,
  resetPlannerVerbIndexCache,
} from '@/lib/v2/convo/tutor/plannerChecks';

describe('conversations v5 V3 · planner with teach', () => {
  it('generated bank for «carros» has teach on every goal', async () => {
    resetMemoryGoalBanks();
    const { bank, fromCache } = await ensureGeneratedGoalBankMemory({
      topicLabel: 'carros',
    });
    assert.equal(fromCache, false);
    assert.ok(bank.goals.length >= 4);
    for (const g of bank.goals) {
      assert.ok(g.teach?.tl?.trim(), `missing teach.tl on ${g.id}`);
      assert.ok(g.teach?.ar?.trim(), `missing teach.ar on ${g.id}`);
      assert.ok(
        g.teach?.meaning_eg?.trim(),
        `missing teach.meaning_eg on ${g.id}`,
      );
    }
  });

  it('wrong form of a table verb is dropped; outside-table verb kept', () => {
    resetPlannerVerbIndexCache();
    // "estao" without ã — related to estar but not a verified form
    const bad: ConvoGoal = {
      id: 'bad.estar',
      intent_eg: 'يقول حاله',
      examples_tl: ['Eu estao bem.'],
      keywords: keywordsFromExamples(['Eu estao bem.']),
      help: {
        frame_tl: 'Eu ___ bem.',
        eg: 'قول أنا كويس',
        chips: ['Eu estou bem.'],
      },
      teach: {
        tl: 'Eu estao bem 👉',
        ar: 'أنا كويس',
        meaning_eg: 'estao = غلط',
      },
    };
    const goodOutside: ConvoGoal = {
      id: 'ok.custar',
      intent_eg: 'يسأل عن السعر',
      examples_tl: ['Quanto custa isto?'],
      keywords: keywordsFromExamples(['Quanto custa isto?']),
      help: {
        frame_tl: 'Quanto custa ___?',
        eg: 'اسأل بكام',
        chips: ['Quanto custa isto?'],
      },
      teach: {
        tl: 'Quanto custa isto? 👉',
        ar: 'دي بكام؟',
        meaning_eg: 'quanto custa = بكام',
      },
    };
    const wrong = findWrongTableVerbForm('Eu estao bem.');
    assert.ok(wrong, 'expected estao to flag as wrong table form');
    assert.equal(checkPlannerGoal(bad).ok, false);
    assert.equal(checkPlannerGoal(goodOutside).ok, true);

    const { kept, dropped } = filterPlannerGoals([bad, goodOutside]);
    assert.equal(kept.length, 1);
    assert.equal(kept[0]!.id, 'ok.custar');
    assert.ok(dropped.some((d) => d.id === 'bad.estar'));
  });

  it('second request hits the memory cache', async () => {
    resetMemoryGoalBanks();
    let calls = 0;
    const generator: GoalGenerator = async (input) => {
      calls += 1;
      return stubGenerateGoals(input);
    };
    const first = await ensureGeneratedGoalBankMemory({
      topicLabel: 'carros',
      generator,
    });
    const second = await ensureGeneratedGoalBankMemory({
      topicLabel: 'carros',
      generator,
    });
    assert.equal(first.fromCache, false);
    assert.equal(second.fromCache, true);
    assert.equal(calls, 1);
    assert.equal(
      topicSlugFromLabel('carros'),
      second.bank.topic_id,
    );
  });
});
