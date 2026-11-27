import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  detectExplainRequest,
  isTopicRequestText,
} from '@/lib/v2/convo/sideChannel';

describe('conversations v5 V5 · explain detection', () => {
  const cases: Array<{
    text: string;
    kind: ReturnType<typeof detectExplainRequest> extends infer R
      ? R extends { kind: infer K }
        ? K | null
        : null
      : null;
  }> = [
    { text: 'إزاي أقول دي بكام؟', kind: 'howto' },
    { text: 'طب لو في محل وعايز أسأل دي بكام؟', kind: 'howto' },
    { text: 'ازاي اقول انا تعبان', kind: 'howto' },
    { text: 'يعني إيه esquina؟', kind: 'meaning' },
    { text: 'ليه à مش a؟', kind: 'why' },
    { text: 'ليه قال estou مش sou؟', kind: 'why' },
    { text: 'عايز المضارع بتاع estar', kind: 'rule' },
    { text: 'امتى أستخدم ser؟', kind: 'rule' },
    { text: 'الفرق بين isto و aquilo', kind: 'rule' },
    { text: 'عايز أتعلم الاتجاهات', kind: null },
    { text: 'طب ليه بيقولوا كده مش فاهم خالص؟', kind: 'why' },
  ];

  for (const c of cases) {
    it(`${JSON.stringify(c.text)} → ${c.kind ?? 'null (topic/other)'}`, () => {
      const got = detectExplainRequest(c.text);
      if (c.kind === null) {
        assert.equal(got, null);
        assert.equal(isTopicRequestText(c.text), true);
      } else {
        assert.ok(got, `expected ${c.kind}, got null`);
        assert.equal(got!.kind, c.kind);
      }
    });
  }

  it('«عايز المضارع بتاع estar» is rule, not a topic request', () => {
    const got = detectExplainRequest('عايز المضارع بتاع estar');
    assert.equal(got?.kind, 'rule');
    assert.equal(isTopicRequestText('عايز المضارع بتاع estar'), false);
  });
});
