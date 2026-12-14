import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LessonPack } from '../lib/v2/content/lesson';
import type { Item } from '../lib/v2/content/items';
import {
  buildLessonChatTurns,
  fillerTexts,
  maxTeacherRun,
  pageHrefForStep,
  preferTeacherAudio,
  remainingChips,
  resumeRecapEg,
  resumeToTurnIndex,
  shouldShowReactMiss,
  shouldShowReactOk,
  startCursor,
  completeTurn,
  visibleTurns,
  visibleWindow,
  assertTurnGating,
  turnToResume,
  type LessonChatTurn,
  type ReplyChip,
} from '../lib/v2/lessonChat';

function word(id: string, tl: string, ar: string): Item {
  return {
    type: 'word',
    id,
    tl,
    ar,
    gender: 'm',
    image: { key: id, url: `https://example.com/${id}.png` },
  };
}

function phrase(id: string, tl: string, ar: string): Item {
  return {
    type: 'phrase',
    id,
    tl,
    ar,
    context_eg: 'لما تطلب',
    cloze: tl.split(/\s+/).slice(-1)[0]!,
    image: { key: id, url: `https://example.com/${id}.png` },
  };
}

function miniPack(): LessonPack {
  const items: Item[] = [
    word('word.cafe', 'um café', 'قهوة'),
    word('word.agua', 'uma água', 'مية'),
    phrase('phrase.queria', 'Queria um café, por favor.', 'لو سمحت قهوة'),
    word('word.diga', 'Diga', 'اتفضل'),
  ];
  return {
    lesson: {
      id: 'pt-PT.d03',
      target_lang: 'pt-PT',
      day: 3,
      phase: 1,
      week: 1,
      kind: 'lesson',
      situation: { tl: 'No café', eg: 'في الكافيه' },
      can_do: [],
      pages: ['story', 'vocab', 'pattern'],
    },
    items,
    pages: [
      {
        id: 'story',
        preset: 'story',
        mode: 'static',
        title: [{ text: 'القصة' }],
        blocks: [],
      },
      {
        id: 'vocab',
        preset: 'vocab_flow',
        mode: 'static',
        title: [{ text: 'الكلمات' }],
        blocks: [
          {
            type: 'cards',
            items: items.map((i) => i.id),
          },
        ],
      },
      {
        id: 'pattern',
        preset: 'pattern',
        mode: 'sections',
        title: [{ text: 'القاعدة' }],
        explain: [
          {
            text: 'لما تطلب حاجة بتبدأ بـ Queria وتخلّص بـ por favor.',
          },
        ],
        blocks: [
          {
            type: 'formula',
            slots: [
              { tl: 'Queria' },
              { name_eg: 'الحاجة' },
              { tl: 'por favor' },
            ],
          },
        ],
      },
      {
        id: 'story_test',
        preset: 'story',
        role: 'test',
        mode: 'static',
        title: [{ text: 'القصة تاني' }],
        blocks: [],
      },
    ],
    questions: [
      {
        id: 'q1',
        type: 'choice',
        skill: 'reading',
        prompt_eg: 'إيه معنى um café؟',
        options: ['قهوة', 'مية', 'خبز'],
        correct: 0,
      },
      {
        id: 'q2',
        type: 'choice',
        skill: 'listening',
        prompt_eg: 'سمعت إيه؟',
        options: ['Diga', 'Bom dia', 'Obrigado'],
        correct: 0,
      },
    ],
  } as unknown as LessonPack;
}

describe('buildLessonChatTurns', () => {
  it('builds story → vocab → pattern → find_image → story_test → questions → close', () => {
    const { turns, steps } = buildLessonChatTurns({
      pack: miniPack(),
      day: 3,
      seed: 1,
    });
    assert.ok(turns.length >= 6);
    assert.equal(turns[0]!.content.kind, 'story');
    assert.ok(turns.some((t) => t.content.kind === 'item'));
    assert.ok(turns.some((t) => t.content.kind === 'pattern'));
    assert.ok(turns.some((t) => t.content.kind === 'find_image'));
    assert.ok(turns.some((t) => t.content.kind === 'story_test'));
    assert.ok(turns.some((t) => t.content.kind === 'day_question'));
    assert.equal(turns[turns.length - 1]!.content.kind, 'end_summary');
    assert.ok(steps.some((s) => s.title === 'القصة'));
  });

  it('never puts more than 2 teacher bubbles on a turn', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 2 });
    assert.ok(maxTeacherRun(turns) <= 2);
  });

  it('does not repeat filler text within a lesson', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 3 });
    const texts = fillerTexts(turns);
    assert.equal(texts.length, new Set(texts).size);
  });

  it('uses chat_script when present', () => {
    const { turns } = buildLessonChatTurns({
      pack: miniPack(),
      chatScript: {
        'before:story': {
          type: 'open',
          eg: 'النهارده هنروح الكافيه مع إينيس.',
        },
      },
      seed: 0,
    });
    assert.ok(
      turns[0]!.teacher.some((b) =>
        b.text.includes('الكافيه مع إينيس'),
      ),
    );
  });
});

describe('turn gating', () => {
  it('does not reveal the next turn before the learner acts', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 4 });
    let cursor = startCursor(0);
    assert.equal(visibleTurns(turns, cursor).length, 1);
    assert.equal(assertTurnGating(turns, cursor).ok, true);
    cursor = completeTurn(turns, cursor);
    assert.equal(visibleTurns(turns, cursor).length, 2);
    assert.equal(assertTurnGating(turns, cursor).ok, true);
  });
});

describe('react policy', () => {
  it('shows react_ok about one in three, miss always', () => {
    let okCount = 0;
    for (let i = 0; i < 30; i++) {
      if (shouldShowReactOk(i)) okCount += 1;
      assert.equal(shouldShowReactMiss(i), true);
    }
    assert.ok(okCount >= 8 && okCount <= 12);
  });
});

describe('mode switch mapping', () => {
  it('preserves step and item index when mapping turn ↔ resume', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 5 });
    const itemTurn = turns.find(
      (t) => t.content.kind === 'item' && typeof t.itemIndex === 'number',
    );
    assert.ok(itemTurn);
    const resume = turnToResume(itemTurn!);
    assert.equal(resume.step_id, itemTurn!.stepId);
    assert.equal(resume.item_index, itemTurn!.itemIndex);
    assert.equal(resume.turn_index, itemTurn!.index);

    const back = resumeToTurnIndex(turns, {
      step_id: resume.step_id,
      item_index: resume.item_index,
    });
    assert.equal(back, itemTurn!.index);

    assert.equal(
      pageHrefForStep(3, 'find_image'),
      '/day/3/find-image',
    );
    assert.equal(pageHrefForStep(3, 'vocab'), '/day/3/page/vocab');
  });

  it('prefers explicit turn_index on resume', () => {
    const turns = [
      { index: 0, stepId: 'a', stepTitle: '', transitionKey: '', teacher: [], content: { kind: 'story' }, chips: [] },
      { index: 1, stepId: 'b', stepTitle: '', transitionKey: '', teacher: [], content: { kind: 'item' }, chips: [], itemIndex: 0 },
    ] as LessonChatTurn[];
    assert.equal(
      resumeToTurnIndex(turns, { step_id: 'b', item_index: 0, turn_index: 1 }),
      1,
    );
  });
});

describe('C1.1 chat renderer contract', () => {
  it('opening shows exactly one turn; each advance adds one', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 11 });
    let cursor = startCursor(0);
    assert.equal(visibleTurns(turns, cursor).length, 1);
    assert.equal(visibleTurns(turns, cursor)[0]!.index, 0);
    const before = visibleTurns(turns, cursor).length;
    cursor = completeTurn(turns, cursor);
    assert.equal(visibleTurns(turns, cursor).length, before + 1);
  });

  it('arrow gate: micro_check and day_question need an answer; chips never include تمام/كمّلي', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 12 });
    for (const t of turns) {
      for (const c of t.chips) {
        assert.notEqual(c.id, 'ok');
        assert.notEqual(c.id, 'continue');
        assert.notEqual(c.label, 'تمام');
        assert.notEqual(c.label, 'كمّلي');
      }
    }
    const check = turns.find((t) => t.content.kind === 'micro_check');
    const q = turns.find((t) => t.content.kind === 'day_question');
    assert.ok(check);
    assert.ok(q);
    assert.deepEqual(check!.chips, []);
    assert.deepEqual(q!.chips, []);
  });

  it('story turn is StoryPlayer path (empty chips, story kind + pageId)', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 13 });
    const story = turns.find((t) => t.content.kind === 'story');
    assert.ok(story);
    assert.equal(story!.chips.length, 0);
    assert.equal(typeof story!.content.pageId, 'string');
  });

  it('day 3 chat vocab item/check ids match buildVocabFlow order', async () => {
    await assertChatMatchesVocabFlow(miniPack(), 3);
  });

  it('day 8-like chat vocab item/check ids match buildVocabFlow order', async () => {
    await assertChatMatchesVocabFlow(day8LikePack(), 8);
  });

  it('no micro_check has duplicate option ids or labels', () => {
    for (const pack of [miniPack(), day8LikePack()]) {
      const { turns } = buildLessonChatTurns({
        pack,
        day: pack.lesson.day,
        seed: pack.lesson.day,
      });
      for (const t of turns) {
        if (t.content.kind !== 'micro_check') continue;
        const slide = t.content.slide as {
          options?: Array<{ id: string; label: string }>;
        };
        const opts = slide.options ?? [];
        const ids = opts.map((o) => o.id);
        const labels = opts.map((o) => o.label.trim().toLowerCase());
        assert.equal(
          ids.length,
          new Set(ids).size,
          `duplicate option ids on ${JSON.stringify(ids)}`,
        );
        assert.equal(
          labels.length,
          new Set(labels).size,
          `duplicate option labels on ${JSON.stringify(labels)}`,
        );
      }
    }
  });
});

describe('C1.3 resume dump fix', () => {
  it('resume at turn N shows only that turn until advance', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 21 });
    assert.ok(turns.length > 4);
    const n = 3;
    const floor = n;
    let active = n;
    let visible = visibleWindow(turns, floor, active);
    assert.equal(visible.length, 1);
    assert.equal(visible[0]!.index, n);

    active += 1;
    visible = visibleWindow(turns, floor, active);
    assert.equal(visible.length, 2);
    assert.equal(visible[0]!.index, n);
    assert.equal(visible[1]!.index, n + 1);
  });

  it('restart from الأول resets floor to 0 (only turn 0)', () => {
    const { turns } = buildLessonChatTurns({ pack: miniPack(), seed: 22 });
    const afterRestart = visibleWindow(turns, 0, 0);
    assert.equal(afterRestart.length, 1);
    assert.equal(afterRestart[0]!.index, 0);
  });
});

describe('C1.2 chat polish helpers', () => {
  it('remainingChips hides used ids (chosen chip history)', () => {
    const chips: ReplyChip[] = [
      { id: 'again', label: 'تاني' },
      { id: 'why', label: 'يعني إيه؟' },
    ];
    assert.deepEqual(
      remainingChips(chips, ['why']).map((c) => c.id),
      ['again'],
    );
    assert.deepEqual(remainingChips(chips, ['again', 'why']), []);
  });

  it('preferTeacherAudio uses audio_url when set', () => {
    assert.deepEqual(
      preferTeacherAudio({
        text: 'أهلاً',
        audioUrl: 'https://cdn.example/a.mp3',
      }),
      { kind: 'url', url: 'https://cdn.example/a.mp3' },
    );
    assert.deepEqual(preferTeacherAudio({ text: 'أهلاً' }), {
      kind: 'tts',
      text: 'أهلاً',
    });
    assert.equal(preferTeacherAudio({ text: '  ' }), null);
  });

  it('resumeRecapEg includes last item TL', () => {
    const line = resumeRecapEg({
      itemTl: 'um café',
      itemAr: 'قهوة',
    });
    assert.match(line, /um café/);
    assert.match(line, /قهوة/);
    assert.match(resumeRecapEg({}), /أهلاً بيك تاني/);
  });
});

function flowStructureFingerprint(
  slides: Array<{ kind: string; itemId?: string }>,
): string[] {
  return slides
    .filter((s) => s.kind !== 'end')
    .map((s) => {
      if (s.kind === 'micro_check') return `check:${s.itemId}`;
      if (s.kind === 'breather') return 'breather';
      if (s.kind === 'tip') return 'tip';
      return `${s.kind}:${s.itemId ?? ''}`;
    });
}

async function assertChatMatchesVocabFlow(pack: LessonPack, day: number) {
  const { buildVocabFlow } = await import('../lib/v2/vocabFlow/buildFlow');
  const vocabPage = pack.pages.find((p) => p.preset === 'vocab_flow');
  assert.ok(vocabPage);
  const cardsBlock = vocabPage!.blocks.find((b) => b.type === 'cards');
  const itemIds =
    cardsBlock && 'items' in cardsBlock && Array.isArray(cardsBlock.items)
      ? (cardsBlock.items as string[])
      : pack.items.map((i) => i.id);

  // Page mode uses Math.random for check *types*; positions/ids are deterministic.
  const pageSlides = buildVocabFlow({
    itemIds,
    items: pack.items,
    storyLines: [],
    cast: [],
    rand: () => 0.42,
  });

  const { turns } = buildLessonChatTurns({
    pack,
    day,
    seed: day,
    storyLines: [],
    cast: [],
  });
  const chatSlides = turns
    .filter((t) =>
      ['item', 'phrase_in_use', 'micro_check', 'breather', 'tip'].includes(
        t.content.kind,
      ),
    )
    .map((t) => t.content.slide as { kind: string; itemId?: string });

  assert.deepEqual(
    flowStructureFingerprint(chatSlides),
    flowStructureFingerprint(pageSlides),
    `day ${day} chat vs page vocab_flow mismatch`,
  );
}

function day8LikePack(): LessonPack {
  const items: Item[] = [
    word('word.um', 'um', 'واحد'),
    word('word.dois', 'dois', 'اتنين'),
    word('word.tres', 'três', 'ثلاثة'),
    word('word.euro', 'euro', 'يورو'),
    word('word.euros', 'euros', 'يورو'),
    phrase('phrase.sao_dois', 'São dois euros.', 'اتنين يورو'),
    phrase('phrase.sao_tres', 'São três euros.', 'تلاتة يورو'),
  ];
  return {
    lesson: {
      id: 'pt-PT.d08',
      target_lang: 'pt-PT',
      day: 8,
      phase: 1,
      week: 2,
      kind: 'lesson',
      situation: { tl: 'Números', eg: 'الأرقام' },
      can_do: [],
      pages: ['story', 'vocab', 'pattern'],
    },
    items,
    pages: [
      {
        id: 'story',
        preset: 'story',
        mode: 'static',
        title: [{ text: 'القصة' }],
        blocks: [],
      },
      {
        id: 'vocab',
        preset: 'vocab_flow',
        mode: 'static',
        title: [{ text: 'الكلمات' }],
        blocks: [
          {
            type: 'cards',
            items: items.map((i) => i.id),
          },
        ],
      },
      {
        id: 'pattern',
        preset: 'pattern',
        mode: 'sections',
        title: [{ text: 'القاعدة' }],
        explain: [{ text: 'الأرقام بتيجي قبل الاسم.' }],
        blocks: [
          {
            type: 'formula',
            slots: [{ tl: 'São' }, { name_eg: 'رقم' }, { tl: 'euros' }],
          },
        ],
      },
    ],
    questions: [
      {
        id: 'q1',
        type: 'choice',
        skill: 'reading',
        prompt: [{ lang: 'eg', text: 'يعني إيه dois؟' }],
        options: ['اتنين', 'تلاتة', 'واحد'],
        answer: 0,
      },
    ],
  } as unknown as LessonPack;
}
