import type { LessonPack } from '@/lib/v2/content/lesson';
import type { Item } from '@/lib/v2/content/items';
import { findImageStepVisible } from '@/lib/v2/findImage/buildRounds';
import { plainRt } from '@/lib/v2/render/speechTarget';
import {
  buildVocabFlow,
  type VocabFlowSlide,
  type VocabFlowStoryLine,
} from '@/lib/v2/vocabFlow/buildFlow';
import { resolveFiller, whyFromScript } from './resolveFillers';
import type {
  ChatScript,
  FillerType,
  LessonChatBuildResult,
  LessonChatTurn,
  ReplyChip,
  TeacherBubble,
} from './types';

const CHIP_AGAIN: ReplyChip = { id: 'again', label: 'تاني' };
const CHIP_WHY: ReplyChip = { id: 'why', label: 'يعني إيه؟' };
const CHIP_ANOTHER: ReplyChip = { id: 'another_example', label: 'مثال تاني' };

export type BuildLessonChatTurnsOpts = {
  pack: LessonPack;
  chatScript?: ChatScript | null;
  /** Story lines for vocab flow context (optional). */
  storyLines?: VocabFlowStoryLine[];
  cast?: Array<{ id: string; name: string }>;
  /** Day number for close line. */
  day?: number;
  /** Tomorrow teaser Egyptian (optional). */
  tomorrowEg?: string;
  /** Seed for template rotation. */
  seed?: number;
  /**
   * When true (default), fill ~half of transitions with templates when no script.
   * Open / after_story / before_* / close always try for a filler.
   */
  halfDensity?: boolean;
};

function itemById(items: Item[], id: string): Item | undefined {
  return items.find((i) => i.id === id);
}

function itemNoteWhy(item: Item | undefined): string | undefined {
  if (!item) return undefined;
  if ('eg_note' in item && typeof item.eg_note === 'string' && item.eg_note.trim()) {
    return item.eg_note.trim();
  }
  if ('context_eg' in item && typeof item.context_eg === 'string' && item.context_eg.trim()) {
    return item.context_eg.trim();
  }
  return undefined;
}

function isPhraseLike(item: Item | undefined): boolean {
  return Boolean(item && (item.type === 'phrase' || item.type === 'sentence'));
}

function preferredForSlide(
  slide: VocabFlowSlide,
  items: Item[],
  prevWasItem: boolean,
): FillerType {
  if (slide.kind === 'micro_check') return 'check_in';
  if (slide.kind === 'breather') return 'breather';
  if (slide.kind === 'tip') return 'notice';
  if (slide.kind === 'item' || slide.kind === 'phrase_in_use') {
    const item = itemById(items, slide.itemId);
    if (isPhraseLike(item)) return 'build';
    if (prevWasItem) return 'bridge';
    return 'hook';
  }
  return 'bridge';
}

function alwaysFillType(type: FillerType): boolean {
  return (
    type === 'open' ||
    type === 'after_story' ||
    type === 'before_rule' ||
    type === 'before_game' ||
    type === 'before_replay' ||
    type === 'before_questions' ||
    type === 'close' ||
    type === 'check_in' ||
    type === 'breather'
  );
}

/**
 * Build the ordered chat turns for a lesson pack (23 §4–§6).
 * Pure: no I/O. Fillers from chat_script or template bank.
 */
export function buildLessonChatTurns(
  opts: BuildLessonChatTurnsOpts,
): LessonChatBuildResult {
  const pack = opts.pack;
  const items = pack.items ?? [];
  const halfDensity = opts.halfDensity !== false;
  const usedTexts = new Set<string>();
  let lastFillerType: FillerType | null = null;
  let slot = opts.seed ?? 0;
  let fillerSlot = 0;

  const pages = pack.pages.filter((p) => p.role !== 'test');
  const storyPage =
    pages.find((p) => p.preset === 'story') ??
    pages.find((p) => p.preset === 'story' && p.role !== 'test');
  const vocabPage = pages.find((p) => p.preset === 'vocab_flow');
  const patternPage = pages.find(
    (p) => p.preset === 'pattern' || p.mode === 'sections',
  );
  const testStory = pack.pages.find(
    (p) => p.preset === 'story' && p.role === 'test',
  );
  const showFindImage = findImageStepVisible(items);
  const dayQuestions = (pack.questions ?? []).filter((q) => {
    const u = (q as { use?: string }).use;
    return u !== 'practice';
  });

  const steps: Array<{ id: string; title: string }> = [];
  if (storyPage) steps.push({ id: storyPage.id, title: 'القصة' });
  if (vocabPage) {
    steps.push({
      id: vocabPage.id,
      title: plainRt(vocabPage.title) || 'الكلمات',
    });
  }
  if (patternPage) {
    steps.push({
      id: patternPage.id,
      title: plainRt(patternPage.title) || 'القاعدة',
    });
  }
  if (showFindImage) steps.push({ id: 'find_image', title: 'لاقي الصورة' });
  if (testStory) steps.push({ id: testStory.id, title: 'القصة تاني' });
  if (dayQuestions.length) steps.push({ id: 'day_questions', title: 'الأسئلة' });

  const turns: LessonChatTurn[] = [];

  const pushFillerBubbles = (
    transitionKey: string,
    preferredType: FillerType,
  ): { bubbles: TeacherBubble[]; why?: string } => {
    const allow =
      alwaysFillType(preferredType) ||
      !halfDensity ||
      fillerSlot % 2 === 0;
    fillerSlot += 1;
    const resolved = resolveFiller({
      transitionKey,
      preferredType,
      chatScript: opts.chatScript,
      usedTexts,
      lastFillerType,
      slot: slot++,
      allowFiller: allow,
    });
    if (!resolved) return { bubbles: [] };
    lastFillerType = resolved.type;
    return {
      bubbles: [
        {
          kind: 'teacher',
          text: resolved.eg,
          fillerType: resolved.type,
          audio_url: resolved.audio_url,
        },
      ],
      why: resolved.why,
    };
  };

  const pushTurn = (turn: Omit<LessonChatTurn, 'index'>) => {
    turns.push({ ...turn, index: turns.length });
  };

  // --- Open + story ---
  if (storyPage) {
    const { bubbles } = pushFillerBubbles('before:story', 'open');
    // Open may be 1–2 bubbles: if open was short, allow a second from after open template only when script has it.
    const openExtra = opts.chatScript?.['before:story:2'];
    const teacher = [...bubbles];
    if (openExtra?.eg && teacher.length < 2 && !usedTexts.has(openExtra.eg.trim())) {
      usedTexts.add(openExtra.eg.trim());
      teacher.push({
        kind: 'teacher',
        text: openExtra.eg.trim(),
        fillerType: openExtra.type,
        audio_url: openExtra.audio_url,
      });
      lastFillerType = openExtra.type;
    }
    pushTurn({
      stepId: storyPage.id,
      stepTitle: 'القصة',
      transitionKey: 'before:story',
      teacher,
      content: { kind: 'story', pageId: storyPage.id },
      chips: [], // «خلصت» on the card
    });
  }

  // --- vocab_flow ---
  let itemSlideIndex = 0;
  let prevWasItem = false;
  if (vocabPage) {
    // after_story before first vocab turn
    const afterStory = pushFillerBubbles('after:story', 'after_story');

    const cardsBlock = vocabPage.blocks.find((b) => b.type === 'cards');
    const candidateIds =
      cardsBlock && 'items' in cardsBlock && Array.isArray(cardsBlock.items)
        ? (cardsBlock.items as string[])
        : items.filter((i) => i.type === 'word' || i.type === 'phrase').map((i) => i.id);

    const slides = buildVocabFlow({
      itemIds: candidateIds,
      items,
      storyLines: opts.storyLines ?? [],
      cast: opts.cast ?? [],
      rand: () => {
        slot += 1;
        return (slot % 10) / 10;
      },
    });

    let firstVocab = true;
    for (const slide of slides) {
      if (slide.kind === 'end') continue;

      const preferred = preferredForSlide(slide, items, prevWasItem);
      const key =
        slide.kind === 'micro_check'
          ? `before:check:${slide.itemId}:${slide.checkType}`
          : slide.kind === 'breather'
            ? `before:breather`
            : slide.kind === 'tip'
              ? `before:tip:${slide.tipIndex}`
              : `before:item:${slide.itemId}`;

      const { bubbles, why: fillerWhy } = pushFillerBubbles(key, preferred);
      const teacher =
        firstVocab && afterStory.bubbles.length
          ? [...afterStory.bubbles, ...bubbles].slice(0, 2)
          : bubbles;
      firstVocab = false;

      if (slide.kind === 'micro_check') {
        pushTurn({
          stepId: vocabPage.id,
          stepTitle: plainRt(vocabPage.title) || 'الكلمات',
          itemIndex: itemSlideIndex,
          transitionKey: key,
          teacher,
          content: {
            kind: 'micro_check',
            slide,
            itemId: slide.itemId,
          },
          chips: [],
        });
        prevWasItem = false;
        continue;
      }

      if (slide.kind === 'breather') {
        pushTurn({
          stepId: vocabPage.id,
          stepTitle: plainRt(vocabPage.title) || 'الكلمات',
          itemIndex: itemSlideIndex,
          transitionKey: key,
          teacher,
          content: { kind: 'breather', slide },
          chips: [],
        });
        prevWasItem = false;
        continue;
      }

      if (slide.kind === 'tip') {
        pushTurn({
          stepId: vocabPage.id,
          stepTitle: plainRt(vocabPage.title) || 'الكلمات',
          itemIndex: itemSlideIndex,
          transitionKey: key,
          teacher,
          content: { kind: 'tip', slide },
          chips: [],
        });
        prevWasItem = false;
        continue;
      }

      const itemId = slide.itemId;
      const item = itemById(items, itemId);
      const why =
        fillerWhy ||
        whyFromScript(opts.chatScript, `why:item:${itemId}`) ||
        itemNoteWhy(item);
      const chips: ReplyChip[] = [CHIP_AGAIN];
      if (why) chips.push(CHIP_WHY);

      // set / picture-cards: teach_eg as Nour bubbles (on the set, or first value).
      const teachFromSlide =
        slide.kind === 'item' && slide.teachEg?.length ? slide.teachEg : null;
      const teachFromSet =
        slide.kind === 'item' &&
        item?.type === 'set' &&
        !slide.setRecap &&
        Array.isArray((item as { teach_eg?: string[] }).teach_eg)
          ? (item as { teach_eg: string[] }).teach_eg
          : null;
      const teachLines = (teachFromSlide ?? teachFromSet ?? [])
        .map((t) => t.trim())
        .filter(Boolean);
      const teacherWithTeach: TeacherBubble[] = [...teacher];
      for (const line of teachLines) {
        if (teacherWithTeach.length >= 2) break;
        if (teacherWithTeach.some((b) => b.text.trim() === line)) continue;
        teacherWithTeach.push({
          kind: 'teacher',
          text: line,
          fillerType: 'hook',
        });
      }

      pushTurn({
        stepId: vocabPage.id,
        stepTitle: plainRt(vocabPage.title) || 'الكلمات',
        itemIndex: itemSlideIndex,
        transitionKey: key,
        teacher: teacherWithTeach.slice(0, 2),
        content: {
          kind: slide.kind === 'phrase_in_use' ? 'phrase_in_use' : 'item',
          itemId,
          slide,
        },
        chips,
        why,
      });
      itemSlideIndex += 1;
      prevWasItem = true;
    }
  }

  // --- pattern ---
  if (patternPage) {
    const { bubbles } = pushFillerBubbles('before:pattern', 'before_rule');
    const teacher = [...bubbles];
    // Rule in words from page explain / rule_eg — at most one more bubble.
    const ruleEg = patternPage.explain ? plainRt(patternPage.explain) : '';
    if (ruleEg.trim() && teacher.length < 2) {
      const text = ruleEg.trim().slice(0, 120);
      if (!usedTexts.has(text)) {
        usedTexts.add(text);
        teacher.push({ kind: 'teacher', text, fillerType: 'before_rule' });
        lastFillerType = 'before_rule';
      }
    }
    pushTurn({
      stepId: patternPage.id,
      stepTitle: plainRt(patternPage.title) || 'القاعدة',
      transitionKey: 'before:pattern',
      teacher: teacher.slice(0, 2),
      content: { kind: 'pattern', pageId: patternPage.id },
      chips: [CHIP_ANOTHER],
    });
  }

  // --- find image ---
  if (showFindImage) {
    const { bubbles } = pushFillerBubbles('before:find_image', 'before_game');
    pushTurn({
      stepId: 'find_image',
      stepTitle: 'لاقي الصورة',
      transitionKey: 'before:find_image',
      teacher: bubbles,
      content: { kind: 'find_image' },
      chips: [],
    });
  }

  // --- story test ---
  if (testStory) {
    const { bubbles } = pushFillerBubbles('before:story_test', 'before_replay');
    pushTurn({
      stepId: testStory.id,
      stepTitle: 'القصة تاني',
      transitionKey: 'before:story_test',
      teacher: bubbles,
      content: { kind: 'story_test', pageId: testStory.id },
      chips: [],
    });
  }

  // --- day questions ---
  if (dayQuestions.length) {
    const { bubbles } = pushFillerBubbles(
      'before:day_questions',
      'before_questions',
    );
    dayQuestions.forEach((q, i) => {
      const teacher = i === 0 ? bubbles : [];
      pushTurn({
        stepId: 'day_questions',
        stepTitle: 'الأسئلة',
        transitionKey: `before:question:${q.id}`,
        teacher,
        content: {
          kind: 'day_question',
          questionId: q.id,
          questionIndex: i,
          total: dayQuestions.length,
        },
        chips: [],
      });
    });
  }

  // --- close ---
  {
    const day = opts.day ?? pack.lesson?.day ?? 0;
    const closeKey = 'close';
    const { bubbles } = pushFillerBubbles(closeKey, 'close');
    let teacher = bubbles;
    if (opts.tomorrowEg?.trim() && teacher.length < 2) {
      const teaser = opts.tomorrowEg.trim();
      if (!usedTexts.has(teaser)) {
        usedTexts.add(teaser);
        teacher = [
          ...teacher,
          { kind: 'teacher', text: teaser, fillerType: 'close' },
        ];
      }
    }
    if (!teacher.length) {
      // ensure at least a template-ish close via resolve already; if still empty, hardcode one
      teacher = [
        {
          kind: 'teacher',
          text: day ? `خلصت يوم ${day}!` : 'خلصت النهارده!',
          fillerType: 'close',
        },
      ];
    }
    const endStepId =
      steps[steps.length - 1]?.id ?? storyPage?.id ?? 'day_questions';
    pushTurn({
      stepId: endStepId,
      stepTitle: 'النهاية',
      transitionKey: closeKey,
      teacher: teacher.slice(0, 2),
      content: { kind: 'end_summary', day },
      chips: [],
    });
  }

  return { turns, steps };
}

/** Max consecutive teacher bubbles across a turn list (for tests). */
export function maxTeacherRun(turns: LessonChatTurn[]): number {
  let max = 0;
  for (const t of turns) {
    max = Math.max(max, t.teacher.length);
  }
  return max;
}

/** All filler texts used in the build (for repeat checks). */
export function fillerTexts(turns: LessonChatTurn[]): string[] {
  return turns.flatMap((t) => t.teacher.map((b) => b.text));
}
