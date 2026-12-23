/**
 * Planner-only checks against day specs 8 / 9 / 39 (no model, no DB).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Item } from '../lib/v2/content/items';
import { getDaySpec } from '../lib/v2/generation/lesson/daySpec';
import { fillPatternsInBank } from '../lib/v2/generation/lesson/patternFill';
import {
  coveredCountFor,
  planQuestionSlots,
  validatePlannedGrammarCoverage,
} from '../lib/v2/generation/lesson/questionSlots';
import type { OutlineResult } from '../lib/v2/generation/lesson/stages/types';
import type { CoreItem } from '../lib/v2/generation/lesson/coreItems';

function stubBankFromSpec(day: number): {
  items: Item[];
  coreItems: CoreItem[];
  priorityIds: string[];
  targetCount: number;
  outline: OutlineResult;
  patternIds: string[];
} {
  const spec = getDaySpec('pt-PT', day);
  const coreItems = spec.items.map((item) => {
    const { slots: _s, singular_tl: _sg, ...rest } = item;
    return rest as CoreItem;
  });
  const stubs: Item[] = [];
  for (const c of coreItems) {
    if (c.kind === 'set') {
      stubs.push({
        type: 'set',
        id: c.id,
        set_type: c.set_type === 'number' ? 'number' : 'words',
        ordered: Boolean(c.ordered),
        tl: c.tl,
        values: (c.values ?? []).map((v) => ({
          tl: v.tl,
          ar: v.ar,
          ...(typeof v.n === 'number' ? { n: v.n } : {}),
          ...(v.tl_f ? { tl_f: v.tl_f } : {}),
          ...(v.id ? { id: v.id } : {}),
        })),
        has_card: false,
      } as Item);
      continue;
    }
    if (c.kind === 'pattern') {
      stubs.push({
        type: 'pattern',
        id: c.id,
        slots: [],
        examples: [`${c.id}.ex.1`],
        has_card: false,
      } as Item);
      continue;
    }
    if (c.kind === 'verb') {
      stubs.push({
        type: 'verb',
        id: c.id,
        tl: c.tl,
        ar: c.eg || c.tl,
      } as Item);
      continue;
    }
    if (c.kind === 'word') {
      stubs.push({
        type: 'word',
        id: c.id,
        tl: c.tl,
        ar: c.eg || c.tl,
      } as Item);
      continue;
    }
    stubs.push({
      type: 'phrase',
      id: c.id,
      tl: c.tl,
      ar: c.eg || c.tl,
      context_eg: 'x',
      cloze: c.tl.split(/\s+/)[0] ?? c.tl,
    } as Item);
  }
  const items = fillPatternsInBank(stubs, { coreItems });
  const patternIds = coreItems
    .filter((c) => c.kind === 'pattern')
    .map((c) => c.id);
  const introduces = coreItems
    .filter((c) => c.kind !== 'pattern')
    .map((c) => c.id);
  const outline: OutlineResult = {
    items: items.map((i) => ({
      type: i.type,
      id: i.id,
      tl: 'tl' in i && typeof i.tl === 'string' ? i.tl : '',
    })) as OutlineResult['items'],
    pages: [
      {
        index: 0,
        page_id: 'p0_story',
        preset: 'story',
        mode: 'story',
        role: 'intro',
        title: '',
        purpose: '',
        introduces: [],
        assumes: [],
        handoff: '',
      },
      {
        index: 1,
        page_id: 'p1_vocab_flow',
        preset: 'vocab_flow',
        mode: 'static',
        title: '',
        purpose: '',
        introduces: [...introduces],
        assumes: [],
        handoff: '',
      },
      {
        index: 2,
        page_id: 'p2_pattern',
        preset: 'pattern',
        mode: 'static',
        title: '',
        purpose: '',
        introduces: [...patternIds],
        assumes: [],
        handoff: '',
      },
    ],
  };
  return {
    items,
    coreItems,
    priorityIds: coreItems.map((c) => c.id),
    targetCount: spec.questions?.count ?? 12,
    outline,
    patternIds,
  };
}

function normalizeTl(tl: string): string {
  return tl
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[!.?,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('planQuestionSlots day specs 8 / 9 / 39', () => {
  for (const day of [8, 9, 39] as const) {
    it(`day ${day}: two distinct .ex per pattern + same-tl cover`, () => {
      const {
        items,
        coreItems,
        priorityIds,
        targetCount,
        outline,
        patternIds,
      } = stubBankFromSpec(day);

      const { slots } = planQuestionSlots({
        outline,
        items,
        priorityIds,
        coreItems,
        targetCount,
        grammarFocusId: getDaySpec('pt-PT', day).grammar?.id,
      });

      assert.ok(slots.length <= targetCount, `slots ${slots.length} > ${targetCount}`);
      assert.ok(slots.length > 0);

      const planFatals = validatePlannedGrammarCoverage(slots, patternIds, {
        items,
      });
      assert.equal(
        planFatals.length,
        0,
        `day ${day} plan fatals: ${planFatals.join('; ')}`,
      );

      for (const pid of patternIds) {
        const grammar = slots.filter(
          (s) =>
            s.skill === 'grammar' &&
            (s.tests === pid ||
              s.tests.startsWith(`${pid}.`) ||
              s.tests.replace(/\.ex\.\d+$/, '') === pid),
        );
        assert.equal(
          grammar.length,
          2,
          `day ${day} ${pid} grammar=${grammar.length}`,
        );
        const exIds = new Set(grammar.map((s) => s.tests));
        assert.equal(
          exIds.size,
          2,
          `day ${day} ${pid} must use 2 distinct .ex, got ${[...exIds].join(', ')}`,
        );
      }

      if (day === 8) {
        // Day 8 is 1–10 only (no onze/doze) — pattern.sao_x_euros examples_tl.
        const allowed = new Set([
          'e um euro',
          'sao dois euros',
          'sao cinco euros',
          'sao dez euros',
        ]);
        const grammar = slots.filter((s) => s.skill === 'grammar');
        const hit = grammar.some((s) => {
          const item = items.find((i) => i.id === s.tests);
          return (
            item &&
            'tl' in item &&
            allowed.has(normalizeTl(String(item.tl)))
          );
        });
        assert.ok(
          hit,
          'day 8 grammar should test a 1–10 euro example (É um / São dois|cinco|dez).',
        );
        assert.ok(
          coveredCountFor(slots, 'phrase.its_one_euro', items) >= 1 ||
            grammar.some((s) => {
              const item = items.find((i) => i.id === s.tests);
              return (
                item &&
                'tl' in item &&
                normalizeTl(String(item.tl)) === 'e um euro'
              );
            }),
          'day 8 phrase.its_one_euro covered via same-tl pattern .ex',
        );
      }

      if (day === 39) {
        const target = 'sao nove e meia';
        const grammar = slots.filter((s) => s.skill === 'grammar');
        const hit = grammar.some((s) => {
          const item = items.find((i) => i.id === s.tests);
          return (
            item &&
            'tl' in item &&
            normalizeTl(String(item.tl)) === target
          );
        });
        assert.ok(hit, 'day 39 grammar should test São nove e meia.');
        assert.ok(
          coveredCountFor(slots, 'phrase.its_nine_thirty', items) >= 1,
          'day 39 phrase.its_nine_thirty covered via same-tl pattern .ex',
        );
      }

      if (day === 9) {
        assert.equal(patternIds.length, 2, 'day 9 has two patterns');
      }
    });
  }

  it('validatePlannedGrammarCoverage allows set number_feminine alongside 2 .ex pattern slots and still rejects bare pattern slots', () => {
    const items: Item[] = [
      {
        type: 'phrase',
        id: 'pattern.sao_x_euros.ex.1',
        tl: 'São dois euros.',
        ar: 'اتنين يورو.',
        introduced_day: 8,
      } as Item,
      {
        type: 'phrase',
        id: 'pattern.sao_x_euros.ex.2',
        tl: 'São cinco euros.',
        ar: 'خمسة يورو.',
        introduced_day: 8,
      } as Item,
    ];
    const ok = validatePlannedGrammarCoverage(
      [
        {
          slot_id: 's2',
          type: 'number_feminine',
          skill: 'grammar',
          tests: 'numbers.1_10',
          page_index: 1,
          page_id: 'p2',
          use: 'both',
        },
        {
          slot_id: 's3',
          type: 'build_sentence',
          skill: 'grammar',
          tests: 'pattern.sao_x_euros.ex.1',
          page_index: 2,
          page_id: 'p3',
          use: 'both',
        },
        {
          slot_id: 's4',
          type: 'build_sentence',
          skill: 'grammar',
          tests: 'pattern.sao_x_euros.ex.2',
          page_index: 2,
          page_id: 'p3',
          use: 'both',
        },
      ],
      ['pattern.sao_x_euros'],
      { items },
    );
    assert.deepEqual(ok, []);

    const bad = validatePlannedGrammarCoverage(
      [
        {
          slot_id: 's3',
          type: 'build_sentence',
          skill: 'grammar',
          tests: 'pattern.sao_x_euros',
          page_index: 2,
          page_id: 'p3',
          use: 'both',
        },
        {
          slot_id: 's4',
          type: 'build_sentence',
          skill: 'grammar',
          tests: 'pattern.sao_x_euros.ex.2',
          page_index: 2,
          page_id: 'p3',
          use: 'both',
        },
      ],
      ['pattern.sao_x_euros'],
      { items },
    );
    assert.ok(
      bad.some((m) => m.includes('bare/non-ex pattern.sao_x_euros')),
      `expected bare pattern fatal, got ${JSON.stringify(bad)}`,
    );
  });
});
