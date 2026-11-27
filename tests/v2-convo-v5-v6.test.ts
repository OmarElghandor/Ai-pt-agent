import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clearExplainCache,
  runExplain,
  stubExplainCaller,
  validateExplainRaw,
  verifiedPresentTable,
} from '@/lib/v2/convo/explain';

describe('conversations v5 V6 · explain call and card', () => {
  it('estar present table always equals the verified table', () => {
    const verified = verifiedPresentTable('estar');
    assert.ok(verified);
    assert.equal(verified!.length, 5);
    assert.deepEqual(
      verified!.map((r) => r.tl),
      ['estou', 'estás', 'está', 'estamos', 'estão'],
    );

    const validated = validateExplainRaw(
      {
        lemma: 'estar',
        sentence_tl: 'Como estás?',
        meaning_eg: 'إزيك؟',
        why_eg: 'estar مضارع',
        table: [
          { person: 'eu', tl: 'estouX' },
          { person: 'tu', tl: 'voce esta' },
          { person: 'ele', tl: 'ta' },
          { person: 'nos', tl: 'tamos' },
          { person: 'eles', tl: 'estao' },
        ],
        say: 'must not survive',
      },
      'rule',
    );
    assert.equal(validated.ok, true);
    if (!validated.ok) return;
    assert.equal(
      (validated.card as { say?: string }).say,
      undefined,
    );
    assert.deepEqual(
      validated.card.table!.map((r) => r.tl),
      verified!.map((r) => r.tl),
    );
  });

  it('cached question makes no second model call', async () => {
    clearExplainCache();
    let calls = 0;
    const caller = stubExplainCaller({
      sentence_tl: 'Quanto custa isto?',
      meaning_eg: 'بكام دي؟',
    });
    const counting = async (
      input: Parameters<typeof caller>[0],
    ) => {
      calls += 1;
      return caller(input);
    };

    const first = await runExplain({
      question: 'إزاي أقول دي بكام؟',
      kind: 'howto',
      caller: counting,
    });
    assert.equal(first.modelCalls, 1);
    assert.equal(calls, 1);

    const second = await runExplain({
      question: 'إزاي أقول دي بكام؟',
      kind: 'howto',
      caller: counting,
    });
    assert.equal(second.modelCalls, 0);
    assert.equal(calls, 1);
    assert.equal(second.card.from_cache, true);
  });

  it('explain never writes a learner error', async () => {
    clearExplainCache();
    const result = await runExplain({
      question: 'عايز المضارع بتاع estar',
      kind: 'rule',
      caller: stubExplainCaller({ lemma: 'estar' }),
    });
    assert.equal(result.wroteLearnerError, false);
  });
});
