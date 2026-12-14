import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DaySpec, DaySpecItem } from '../lib/v2/generation/lesson/daySpec';
import {
  checkLessonAgainstSpec,
  normalizeSpecText,
  type SpecCheckLesson,
} from '../lib/v2/generation/lesson/specCheck';
import type { Item } from '../lib/v2/content/items';
import type { Page } from '../lib/v2/content/page';
import type { Question } from '../lib/v2/content/lesson';

function baseSpec(over: Partial<DaySpec> & { items: DaySpecItem[] }): DaySpec {
  return {
    spec_version: 1,
    lang: 'pt-PT',
    day: 99,
    week: 1,
    phase: 1,
    kind: 'lesson',
    title: { tl: 'Test', ar: 'اختبار' },
    situation: { eg: 'x', tl: 'x' },
    example_tl: 'Olá',
    can_do: [],
    grammar: null,
    pages: ['story', 'vocab_flow'],
    real_world: null,
    flow: null,
    recycle_ids: [],
    early_chunks_tl: [],
    micro_step: null,
    story: { cast: ['learner', 'ines'], must_cover: [] },
    questions: { count: 10 },
    prompt_notes: {},
    tomorrow: null,
    source: {},
    ...over,
  };
}

function phraseItem(
  id: string,
  tl: string,
  ar = 'معنى',
): Item {
  return {
    type: 'phrase',
    id,
    tl,
    ar,
    has_card: true,
  } as Item;
}

function vocabPage(ids: string[]): Page {
  return {
    id: 'vocab',
    preset: 'vocab_flow',
    title: { eg: 'كلمات' },
    blocks: [{ id: 'c1', type: 'cards', items: ids }],
  } as Page;
}

function storyPage(): Page {
  return {
    id: 'story',
    preset: 'story',
    title: { eg: 'قصة' },
    blocks: [],
  } as Page;
}

function q(id: string, tests: string[]): Question {
  return {
    id,
    type: 'listen_meaning',
    skill: 'listening',
    tests,
    prompt: { eg: 'x' },
  } as Question;
}

describe('normalizeSpecText', () => {
  it('lowercases, NFC, strips punctuation', () => {
    assert.equal(normalizeSpecText('Olá!'), normalizeSpecText('olá'));
    assert.equal(normalizeSpecText('Bom  dia.'), 'bom dia');
  });
});

describe('checkLessonAgainstSpec', () => {
  it('reports missing item id', () => {
    const spec = baseSpec({
      items: [
        {
          id: 'phrase.hello',
          kind: 'phrase',
          tl: 'Olá!',
          eg: 'أهلاً',
          priority: 'useful',
        },
      ],
    });
    const lesson: SpecCheckLesson = {
      items: [],
      pages: [storyPage(), vocabPage([])],
      questions: [],
    };
    const r = checkLessonAgainstSpec(spec, lesson);
    assert.ok(r.missing.some((m) => m.includes('phrase.hello missing')));
  });

  it('reports wrong tl and ar', () => {
    const spec = baseSpec({
      items: [
        {
          id: 'phrase.hello',
          kind: 'phrase',
          tl: 'Olá!',
          eg: 'أهلاً',
          priority: 'useful',
          ar: 'أهلاً',
        },
      ],
    });
    const lesson: SpecCheckLesson = {
      items: [phraseItem('phrase.hello', 'Bom dia!', 'غلط')],
      pages: [storyPage(), vocabPage(['phrase.hello'])],
      questions: [q('q1', ['phrase.hello'])],
    };
    const r = checkLessonAgainstSpec(spec, lesson);
    assert.ok(r.wrong.some((w) => w.includes('tl wrong')));
    assert.ok(r.wrong.some((w) => w.includes('ar wrong')));
  });

  it('checks pattern id only and examples on pattern page', () => {
    const spec = baseSpec({
      pages: ['story', 'vocab_flow', 'pattern'],
      grammar: {
        id: 'g1',
        rule_eg: 'x',
        pattern_ids: ['pattern.chamo_me'],
      },
      items: [
        {
          id: 'pattern.chamo_me',
          kind: 'pattern',
          tl: '(ignored)',
          eg: 'x',
          priority: 'essential',
          examples_tl: ['Chamo-me Omar.'],
        },
      ],
    });
    const patternItem = {
      type: 'pattern',
      id: 'pattern.chamo_me',
      slots: [{ tl: 'Chamo-me' }],
      examples: ['pattern.chamo_me.ex.1'],
      has_card: false,
    } as Item;
    const exItem = phraseItem('pattern.chamo_me.ex.1', 'Chamo-me Omar.');
    const patternPage = {
      id: 'pattern',
      preset: 'pattern',
      title: { eg: 'قاعدة' },
      blocks: [
        {
          id: 'ex',
          type: 'examples',
          items: [{ ref: 'pattern.chamo_me.ex.1' }],
        },
      ],
    } as Page;
    const lesson: SpecCheckLesson = {
      items: [patternItem, exItem],
      pages: [storyPage(), vocabPage([]), patternPage],
      questions: [q('q1', ['pattern.chamo_me'])],
      story: {
        cast: ['learner', 'ines'],
        lines: [{ tl: 'Chamo-me Omar.', ids: ['pattern.chamo_me'] }],
      },
    };
    const r = checkLessonAgainstSpec(spec, lesson);
    assert.equal(
      r.missing.filter((m) => m.includes('examples_tl')).length,
      0,
    );
    assert.ok(!r.wrong.some((w) => w.includes('tl wrong')));
  });

  it('flags essential untested and recycle as card', () => {
    const spec = baseSpec({
      recycle_ids: ['phrase.old'],
      items: [
        {
          id: 'phrase.hello',
          kind: 'phrase',
          tl: 'Olá!',
          eg: 'x',
          priority: 'essential',
        },
      ],
    });
    const lesson: SpecCheckLesson = {
      items: [
        phraseItem('phrase.hello', 'Olá!'),
        phraseItem('phrase.old', 'Tchau!'),
      ],
      pages: [storyPage(), vocabPage(['phrase.hello', 'phrase.old'])],
      questions: [],
    };
    const r = checkLessonAgainstSpec(spec, lesson);
    assert.ok(r.missing.some((m) => m.includes('essential untested')));
    assert.ok(r.wrong.some((w) => w.includes('recycle phrase.old is a card')));
  });

  it('checks flow order via player-style buildVocabFlow', () => {
    const spec = baseSpec({
      flow: ['phrase.a', 'phrase.b'],
      items: [
        {
          id: 'phrase.a',
          kind: 'phrase',
          tl: 'A',
          eg: 'x',
          priority: 'useful',
        },
        {
          id: 'phrase.b',
          kind: 'phrase',
          tl: 'B',
          eg: 'x',
          priority: 'useful',
        },
      ],
    });
    const lesson: SpecCheckLesson = {
      items: [phraseItem('phrase.a', 'A'), phraseItem('phrase.b', 'B')],
      pages: [storyPage(), vocabPage(['phrase.b', 'phrase.a'])],
      questions: [q('q1', ['phrase.a']), q('q2', ['phrase.b'])],
    };
    const r = checkLessonAgainstSpec(spec, lesson);
    assert.ok(r.wrong.includes('flow order'));
  });

  it('allows common_mistakes.wrong only inside wrong:true segments', () => {
    const spec = baseSpec({
      pages: ['story', 'vocab_flow', 'pattern'],
      items: [
        {
          id: 'phrase.hello',
          kind: 'phrase',
          tl: 'Olá!',
          eg: 'x',
          priority: 'useful',
        },
        {
          id: 'pattern.x',
          kind: 'pattern',
          tl: 'x',
          eg: 'x',
          priority: 'useful',
          examples_tl: [],
          common_mistakes: [
            { wrong: 'Me chamo', right: 'Chamo-me', why_eg: 'x' },
          ],
        },
      ],
    });
    const patternPageOk = {
      id: 'pattern',
      preset: 'pattern',
      title: { eg: 'x' },
      blocks: [
        {
          id: 'ex',
          type: 'examples',
          items: [],
        },
        {
          id: 'explain',
          type: 'tip',
          kind: 'rule',
          title: [{ text: 'x', lang: 'eg' }],
          body: [
            { text: 'Me chamo', lang: 'tl', wrong: true },
            { text: 'Chamo-me', lang: 'tl' },
          ],
        },
      ],
    } as unknown as Page;
    const lessonOk: SpecCheckLesson = {
      items: [
        phraseItem('phrase.hello', 'Olá!'),
        {
          type: 'pattern',
          id: 'pattern.x',
          slots: [{ tl: 'x' }],
          examples: ['phrase.hello'],
          has_card: false,
        } as Item,
      ],
      pages: [storyPage(), vocabPage(['phrase.hello']), patternPageOk],
      questions: [q('q1', ['phrase.hello'])],
    };
    const ok = checkLessonAgainstSpec(spec, lessonOk);
    assert.ok(!ok.wrong.some((w) => w.includes('forbidden_tl')));

    const patternPageBad = {
      ...patternPageOk,
      blocks: [
        {
          id: 'explain',
          type: 'tip',
          kind: 'rule',
          title: [{ text: 'x', lang: 'eg' }],
          body: [{ text: 'Me chamo', lang: 'tl' }],
        },
      ],
    } as unknown as Page;
    const lessonBad: SpecCheckLesson = {
      ...lessonOk,
      pages: [storyPage(), vocabPage(['phrase.hello']), patternPageBad],
    };
    const bad = checkLessonAgainstSpec(spec, lessonBad);
    assert.ok(bad.wrong.some((w) => w.includes('forbidden_tl')));
  });

  it('must_cover pattern via ids or examples_tl in story text', () => {
    const spec = baseSpec({
      story: {
        cast: ['learner', 'ines'],
        must_cover: ['pattern.chamo_me', 'phrase.hello'],
      },
      items: [
        {
          id: 'phrase.hello',
          kind: 'phrase',
          tl: 'Olá!',
          eg: 'x',
          priority: 'useful',
        },
        {
          id: 'pattern.chamo_me',
          kind: 'pattern',
          tl: 'x',
          eg: 'x',
          priority: 'useful',
          examples_tl: ['Chamo-me Ana.'],
        },
      ],
    });
    const lesson: SpecCheckLesson = {
      items: [
        phraseItem('phrase.hello', 'Olá!'),
        {
          type: 'pattern',
          id: 'pattern.chamo_me',
          slots: [{ tl: 'x' }],
          examples: [],
          has_card: false,
        } as Item,
      ],
      pages: [storyPage(), vocabPage(['phrase.hello'])],
      questions: [q('q1', ['phrase.hello'])],
      story: {
        cast: ['learner', 'ines'],
        lines: [
          { tl: 'Olá!', ids: ['phrase.hello'] },
          { tl: 'Chamo-me Ana.', ids: [] },
        ],
      },
    };
    const r = checkLessonAgainstSpec(spec, lesson);
    assert.ok(!r.missing.some((m) => m.startsWith('must_cover')));
  });
});
