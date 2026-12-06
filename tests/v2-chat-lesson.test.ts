import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  advanceLesson,
  advanceRepeat,
  continueAfterChat,
  mergeTaughtItems,
  pauseLesson,
  resumeLesson,
} from '@/lib/v2/chat/lesson/advance';
import { planFromBank } from '@/lib/v2/chat/lesson/bank';
import {
  checkRepeatAgainstTarget,
  exactMatchAccepted,
  meaningNearMatchAccepted,
} from '@/lib/v2/chat/lesson/match';
import { judgeLessonAnswer } from '@/lib/v2/chat/lesson/judge';
import {
  currentTask,
  isLessonContinueCue,
  newLessonState,
  validateChatLessonPlan,
} from '@/lib/v2/chat/lesson/plan';
import { buildLessonTrailerMessage } from '@/lib/v2/chat/lesson/trailer';
import {
  stripArabicInsidePt,
  stripCorrectTurnPortuguese,
  stripLessonReplyNoise,
} from '@/lib/v2/chat/lesson/stripMeta';
import { isNewLessonRequest } from '@/lib/v2/chat/teachRequest';
import {
  applyChatOutputFixes,
  findAffirmativeProclisis,
} from '@/lib/v2/chat/outputFixes';
import type { ChatLessonPlan } from '@/lib/v2/chat/lesson/types';
import {
  GUIDED_PRACTICE_CUE,
  buildTeachStartGuidedLines,
  guidedIntroLine,
  guidedTransitionLine,
} from '@/lib/v2/chat/lesson/guided';

const samplePlan: ChatLessonPlan = {
  topic_eg: 'اتجاهات',
  title_eg: 'يمين وشمال',
  items: [
    { tl: 'à direita', eg: 'يمين' },
    { tl: 'à esquerda', eg: 'شمال' },
    { tl: 'em frente ao', eg: 'قدام' },
  ],
  tasks: [
    {
      eg: 'قول إن الكافيه على اليمين',
      accepted_tl: ['O café está à direita.', 'Está à direita.'],
      item_indexes: [0],
    },
    {
      eg: 'قول لف شمال',
      accepted_tl: ['Vira à esquerda.', 'Vira à esquerda'],
      item_indexes: [1],
    },
    {
      eg: 'قول المتحف قدام المكتبة',
      accepted_tl: [
        'O museu está em frente à biblioteca.',
        'Está em frente à biblioteca.',
      ],
      item_indexes: [2],
    },
  ],
};

const tightPlan: ChatLessonPlan = {
  topic_eg: 'اتجاهات',
  title_eg: 'يمين وشمال',
  items: [
    { tl: 'à direita', eg: 'يمين' },
    { tl: 'vira à esquerda', eg: 'لف شمال' },
    { tl: 'museu em frente à biblioteca', eg: 'متحف قدام المكتبة' },
  ],
  tasks: [
    {
      eg: 'صاحبك سألك الكافيه فين — قول على اليمين',
      accepted_tl: ['Está à direita.', 'À direita.'],
      item_indexes: [0],
    },
    {
      eg: 'قول لف شمال',
      accepted_tl: ['Vira à esquerda.', 'Vira à esquerda'],
      item_indexes: [1],
    },
    {
      eg: 'قول المتحف قدام المكتبة',
      accepted_tl: [
        'O museu está em frente à biblioteca.',
        'Museu em frente à biblioteca.',
      ],
      item_indexes: [2],
    },
  ],
};

describe('v2 chat lesson · match', () => {
  it('exact match requires accents', () => {
    assert.ok(
      exactMatchAccepted('O café está à direita.', [
        'O café está à direita.',
      ]),
    );
    assert.equal(
      exactMatchAccepted('O cafe esta a direita', [
        'O café está à direita.',
      ]),
      null,
    );
  });

  it('meaning near-match accepts accent-stripped form', () => {
    assert.ok(
      meaningNearMatchAccepted('O cafe esta a direita', [
        'O café está à direita.',
      ]),
    );
  });

  it('rejects wrong key word', () => {
    assert.equal(
      meaningNearMatchAccepted('O café está à esquerda.', [
        'O café está à direita.',
      ]),
      null,
    );
  });

  it('near-match: dierta ≈ direita (edit ≤2)', () => {
    assert.ok(
      meaningNearMatchAccepted('vira à dierta', ['Vira à direita.']),
    );
  });

  it('near-match: equerda + extra soeconda still covers esquerda', () => {
    assert.ok(
      meaningNearMatchAccepted('Vira na soeconda à equerda.', [
        'Vira à esquerda.',
      ]),
    );
  });

  it('near-match: subject + typos for place answer', () => {
    assert.ok(
      meaningNearMatchAccepted(
        'a farmàcia ao loado da cafe',
        [
          'É ao lado do café.',
          'Está ao lado do café.',
          'A farmácia está ao lado do café.',
        ],
        { placeNouns: ['a farmácia', 'o café'] },
      ),
    );
  });

  it('near-match: rejects conflicting direita vs esquerda', () => {
    assert.equal(
      meaningNearMatchAccepted('Vira à direita.', ['Vira à esquerda.']),
      null,
    );
  });

  it('repeat check: accent-only passes', () => {
    const r = checkRepeatAgainstTarget(
      'O cafe esta a direita',
      'O café está à direita.',
    );
    assert.equal(r.pass, true);
    assert.equal(r.accentOnly, true);
    assert.ok(r.changes.length > 0);
  });

  it('repeat check: spelling ≤2 passes', () => {
    const r = checkRepeatAgainstTarget('Vira à equerda.', 'Vira à esquerda.');
    assert.equal(r.pass, true);
    assert.equal(r.accentOnly, false);
  });

  it('repeat check: wrong word fails', () => {
    const r = checkRepeatAgainstTarget(
      'O café está à esquerda.',
      'O café está à direita.',
    );
    assert.equal(r.pass, false);
  });
});

describe('v2 chat lesson · advance', () => {
  it('teach state starts on task1 with repeat null', () => {
    const s = newLessonState(samplePlan);
    assert.equal(s.step, 'task1');
    assert.equal(s.task_index, 0);
    assert.equal(s.repeat, null);
  });

  it('correct on task2 → task3 card', () => {
    let lesson = newLessonState(samplePlan);
    lesson = { ...lesson, task_index: 1, step: 'task2' };
    const adv = advanceLesson(lesson, {
      verdict: 'correct',
      source: 'code',
    });
    assert.equal(adv.lesson.step, 'task3');
    assert.equal(adv.lesson.task_index, 2);
    assert.equal(currentTask(adv.lesson)?.eg, samplePlan.tasks[2].eg);
  });

  it('correct_form does not advance; sets repeat (legacy)', () => {
    const lesson = newLessonState(samplePlan);
    const adv = advanceLesson(
      lesson,
      {
        verdict: 'correct_form',
        source: 'code',
        corrected_tl: 'O café está à direita.',
      },
      'O cafe esta a direita',
    );
    assert.equal(adv.lesson.task_index, 0);
    assert.equal(adv.showRepeatCard, true);
    assert.ok(adv.lesson.repeat);
    assert.equal(adv.lesson.repeat?.target_tl, 'O café está à direita.');
    assert.equal(adv.needsNextBlock, false);
  });

  it('correct_fixed advances with optional fix card (no repeat gate)', () => {
    const lesson = newLessonState(samplePlan);
    const adv = advanceLesson(
      lesson,
      {
        verdict: 'correct_fixed',
        source: 'code',
        corrected_tl: 'O café está à direita.',
        feedback_eg: 'ضبط النبرة',
        score: 90,
      },
      'O cafe esta a direita',
    );
    assert.equal(adv.lesson.task_index, 1);
    assert.equal(adv.showFixCard, true);
    assert.equal(adv.showRepeatCard, false);
    assert.equal(adv.lesson.repeat, null);
    assert.equal(adv.fixCard?.corrected_tl, 'O café está à direita.');
  });

  it('repeat pass advances', () => {
    let lesson = newLessonState(samplePlan);
    const form = advanceLesson(
      lesson,
      {
        verdict: 'correct_form',
        source: 'code',
        corrected_tl: 'O café está à direita.',
      },
      'O cafe esta a direita',
    );
    const pass = advanceRepeat(
      form.lesson,
      'O café está à direita.',
    );
    assert.equal(pass.lesson.task_index, 1);
    assert.equal(pass.lesson.repeat, null);
  });

  it('two failed repeats force give-answer and advance (miss form)', () => {
    let lesson = newLessonState(samplePlan);
    lesson = advanceLesson(
      lesson,
      {
        verdict: 'correct_form',
        source: 'code',
        corrected_tl: 'O café está à direita.',
      },
      'O cafe',
    ).lesson;
    const fail1 = advanceRepeat(lesson, 'errado');
    assert.equal(fail1.lesson.repeat?.attempts, 1);
    assert.equal(fail1.showRepeatCard, true);
    const fail2 = advanceRepeat(fail1.lesson, 'ainda errado');
    assert.equal(fail2.giveAnswer, true);
    assert.equal(fail2.giveAnswerTl, 'O café está à direita.');
    assert.equal(fail2.missType, 'form');
    assert.equal(fail2.lesson.last_verdict, 'gave_answer');
    assert.equal(fail2.lesson.task_index, 1);
    assert.equal(fail2.lesson.repeat, null);
    assert.equal(fail2.lesson.results.at(-1)?.ok, false);
  });

  it('two wrong_meaning → gave_answer miss meaning', () => {
    let lesson = newLessonState(samplePlan);
    const w1 = advanceLesson(lesson, {
      verdict: 'wrong_meaning',
      source: 'judge',
    });
    assert.equal(w1.lesson.attempts, 1);
    const w2 = advanceLesson(w1.lesson, {
      verdict: 'wrong_meaning',
      source: 'judge',
    });
    assert.equal(w2.lesson.last_verdict, 'gave_answer');
    assert.equal(w2.missType, 'meaning');
    assert.equal(w2.giveAnswer, true);
  });

  it('correct on task3 → needsNextBlock', () => {
    let lesson = newLessonState(samplePlan);
    lesson = { ...lesson, task_index: 2, step: 'task3' };
    const adv = advanceLesson(lesson, {
      verdict: 'correct',
      source: 'code',
    });
    assert.equal(adv.needsNextBlock, true);
    assert.equal(adv.includeRecap, true);
  });

  it('first chat offers leave chips; stays active', () => {
    const lesson = newLessonState(samplePlan);
    const chat = advanceLesson(lesson, {
      verdict: 'chat',
      source: 'judge',
    });
    assert.equal(chat.lesson.status, 'active');
    assert.equal(chat.lesson.chat_away_streak, 1);
    assert.equal(chat.offerLeaveChips, true);
    assert.equal(chat.justPaused, false);
    assert.equal(chat.freeChat, false);
  });

  it('off_task does not offer chips or bump chat streak', () => {
    const lesson = newLessonState(samplePlan);
    const off = advanceLesson(lesson, {
      verdict: 'off_task',
      source: 'judge',
    });
    assert.equal(off.lesson.status, 'active');
    assert.equal(off.lesson.chat_away_streak, 0);
    assert.equal(off.offerLeaveChips, false);
  });

  it('second chat in a row pauses with no leave chips', () => {
    const lesson = newLessonState(samplePlan);
    const c1 = advanceLesson(lesson, { verdict: 'chat', source: 'judge' });
    const c2 = advanceLesson(c1.lesson, { verdict: 'chat', source: 'judge' });
    assert.equal(c2.lesson.status, 'paused');
    assert.equal(c2.justPaused, true);
    assert.equal(c2.offerLeaveChips, false);
    assert.equal(c2.lesson.task_index, 0);
  });

  it('after chips, off_task also pauses', () => {
    const lesson = newLessonState(samplePlan);
    const c1 = advanceLesson(lesson, { verdict: 'chat', source: 'judge' });
    const away = advanceLesson(c1.lesson, {
      verdict: 'off_task',
      source: 'judge',
      off_task_reason: 'question',
    });
    assert.equal(away.lesson.status, 'paused');
    assert.equal(away.justPaused, true);
  });

  it('continue cue matches نكمل الاتجاهات', () => {
    assert.equal(isLessonContinueCue('نكمل'), true);
    assert.equal(isLessonContinueCue('نكمل الاتجاهات'), true);
    assert.equal(isLessonContinueCue('يلا نكمل'), true);
    assert.equal(isLessonContinueCue('sdfgh'), false);
  });

  it('isNewLessonRequest distinguishes teach from why/chat', () => {
    assert.equal(isNewLessonRequest('إزاي أقول بكام؟'), true);
    assert.equal(isNewLessonRequest('علّميني الاتجاهات'), true);
    assert.equal(isNewLessonRequest('ليه à مش a؟'), false);
    assert.equal(isNewLessonRequest('امبارح اتفرجت على ماتش بنفيكا'), false);
  });

  it('chat → continue → answer → chat offers chips again (not paused)', () => {
    let lesson = newLessonState(samplePlan);
    const c1 = advanceLesson(lesson, { verdict: 'chat', source: 'judge' });
    assert.equal(c1.offerLeaveChips, true);
    const cont = continueAfterChat(c1.lesson);
    assert.equal(cont.lesson.chat_away_streak, 0);
    assert.equal(cont.continueAfterChat, true);
    const ans = advanceLesson(cont.lesson, {
      verdict: 'correct',
      source: 'code',
    });
    assert.equal(ans.lesson.chat_away_streak, 0);
    assert.equal(ans.lesson.task_index, 1);
    const c2 = advanceLesson(ans.lesson, { verdict: 'chat', source: 'judge' });
    assert.equal(c2.lesson.status, 'active');
    assert.equal(c2.offerLeaveChips, true);
    assert.equal(c2.justPaused, false);
    assert.equal(c2.lesson.chat_away_streak, 1);
  });

  it('pause chip and resume keep block/step', () => {
    let lesson = newLessonState(samplePlan);
    lesson = { ...lesson, task_index: 2, step: 'task3', block_index: 1 };
    const paused = pauseLesson(lesson);
    assert.equal(paused.lesson.status, 'paused');
    assert.equal(paused.justPaused, true);
    assert.equal(paused.lesson.task_index, 2);
    assert.equal(paused.lesson.block_index, 1);
    const resumed = resumeLesson(paused.lesson);
    assert.equal(resumed.lesson.status, 'active');
    assert.equal(resumed.resumed, true);
    assert.equal(resumed.lesson.task_index, 2);
    assert.equal(resumed.lesson.block_index, 1);
    assert.equal(resumed.lesson.chat_away_streak, 0);
  });

  it('mergeTaughtItems dedupes', () => {
    const merged = mergeTaughtItems(
      [{ tl: 'à direita', eg: 'يمين' }],
      [
        { tl: 'à direita', eg: 'يمين' },
        { tl: 'em frente', eg: 'قدام' },
      ],
    );
    assert.equal(merged.length, 2);
  });
});

describe('v2 chat lesson · plan validate', () => {
  it('accepts a well-formed plan', () => {
    assert.equal(validateChatLessonPlan(tightPlan).ok, true);
  });

  it('rejects translate-style tasks', () => {
    const bad = {
      ...tightPlan,
      tasks: [
        {
          eg: 'ترجم: أنا جعان',
          accepted_tl: ['Estou com fome.', 'Ando com fome.'],
          item_indexes: [0],
        },
        tightPlan.tasks[1],
        tightPlan.tasks[2],
      ],
    };
    const check = validateChatLessonPlan(bad);
    assert.equal(check.ok, false);
    if (!check.ok) assert.match(check.reason, /translate/);
  });
});

describe('v2 chat lesson · trailer', () => {
  it('always includes item meanings', () => {
    const lesson = newLessonState(samplePlan);
    const trailer = buildLessonTrailerMessage({
      teachMd: 'style',
      lesson,
      advance: null,
      learnerText: 'مرحبا',
    });
    assert.match(trailer, /Plan items/);
    assert.match(trailer, /يمين/);
  });

  it('correct_form asks for short EG line only', () => {
    const lesson = {
      ...newLessonState(samplePlan),
      last_verdict: 'correct_form' as const,
    };
    const trailer = buildLessonTrailerMessage({
      teachMd: 'style',
      lesson,
      advance: {
        lesson,
        giveAnswer: false,
        giveAnswerTl: null,
        freeChat: false,
        startNewLesson: false,
        needsNextBlock: false,
        includeRecap: false,
        completedPlan: null,
        showRepeatCard: true,
        showFixCard: false,
        fixCard: null,
        repeatMeaningMiss: false,
        offerLeaveChips: false,
        justPaused: false,
        continueAfterChat: false,
        resumed: false,
        missType: null,
        repeatWordDiffs: null,
        offTaskReason: null,
      },
    });
    assert.match(trailer, /قولها تاني/);
    assert.match(trailer, /The target is/);
    assert.match(trailer, /Do NOT write the Portuguese correction/);
  });

  it('chat trailer does not mention task card', () => {
    const lesson = {
      ...newLessonState(samplePlan),
      last_verdict: 'chat' as const,
    };
    const trailer = buildLessonTrailerMessage({
      lesson,
      advance: {
        lesson,
        giveAnswer: false,
        giveAnswerTl: null,
        freeChat: false,
        startNewLesson: false,
        needsNextBlock: false,
        includeRecap: false,
        completedPlan: null,
        showRepeatCard: false,
        showFixCard: false,
        fixCard: null,
        repeatMeaningMiss: false,
        offerLeaveChips: true,
        justPaused: false,
        continueAfterChat: false,
        resumed: false,
        missType: null,
        repeatWordDiffs: null,
        offTaskReason: null,
      },
      learnerText: 'امبارح اتفرجت على ماتش',
      learnerGender: 'male',
    });
    assert.match(trailer, /chips/);
    assert.doesNotMatch(trailer, /same task card/);
    assert.match(trailer, /إنت \/ قول \/ عايز/);
  });

  it('off_task question trailer does not ask for Portuguese', () => {
    const lesson = {
      ...newLessonState(samplePlan),
      last_verdict: 'off_task' as const,
    };
    const trailer = buildLessonTrailerMessage({
      lesson,
      advance: {
        lesson,
        giveAnswer: false,
        giveAnswerTl: null,
        freeChat: false,
        startNewLesson: false,
        needsNextBlock: false,
        includeRecap: false,
        completedPlan: null,
        showRepeatCard: false,
        showFixCard: false,
        fixCard: null,
        repeatMeaningMiss: false,
        offerLeaveChips: false,
        justPaused: false,
        continueAfterChat: false,
        resumed: false,
        missType: null,
        repeatWordDiffs: null,
        offTaskReason: 'question',
      },
      offTaskReason: 'question',
      learnerGender: 'male',
    });
    assert.match(trailer, /question about the lesson/i);
    assert.match(trailer, /Do NOT ask them to say it in Portuguese/i);
  });

  it('arabic_answer off_task asks for Portuguese', () => {
    const lesson = {
      ...newLessonState(samplePlan),
      last_verdict: 'off_task' as const,
    };
    const trailer = buildLessonTrailerMessage({
      lesson,
      advance: {
        lesson,
        giveAnswer: false,
        giveAnswerTl: null,
        freeChat: false,
        startNewLesson: false,
        needsNextBlock: false,
        includeRecap: false,
        completedPlan: null,
        showRepeatCard: false,
        showFixCard: false,
        fixCard: null,
        repeatMeaningMiss: false,
        offerLeaveChips: false,
        justPaused: false,
        continueAfterChat: false,
        resumed: false,
        missType: null,
        repeatWordDiffs: null,
        offTaskReason: 'arabic_answer',
      },
      offTaskReason: 'arabic_answer',
      learnerGender: 'male',
    });
    assert.match(trailer, /say (?:it|that) in Portuguese/i);
  });
});

describe('v2 chat lesson · correct strip', () => {
  it('keeps Perfeito! and drops next-task PT', () => {
    const out = stripCorrectTurnPortuguese(
      '<pt>Perfeito!</pt>\n<pt>Agora tenta: vira à esquerda.</pt>\nكويس',
    );
    assert.match(out, /Perfeito/);
    assert.doesNotMatch(out, /vira à esquerda/i);
    assert.match(out, /كويس/);
  });

  it('strips Arabic leaked inside pt tags', () => {
    const out = stripArabicInsidePt('<pt>à direita على اليمين</pt> كويس');
    assert.match(out, /à direita/);
    assert.doesNotMatch(out, /<pt>[^<]*على/);
    assert.match(out, /كويس/);
  });
});

describe('v2 chat lesson · judge code overrides', () => {
  it('maps wrong-direction PT to wrong_meaning without LLM', async () => {
    const lesson = newLessonState(samplePlan);
    const task = lesson.plan.tasks[0]!;
    const r = await judgeLessonAnswer({
      lesson,
      task,
      learnerText: 'À esquerda.',
      learnerGender: 'male',
    });
    assert.equal(r.verdict, 'wrong_meaning');
    assert.equal(r.source, 'code');
  });

  it('accepts polite extras on an otherwise exact answer', async () => {
    const lesson = newLessonState(samplePlan);
    const task = lesson.plan.tasks[1]!;
    const r = await judgeLessonAnswer({
      lesson,
      task,
      learnerText: 'Vira à esquerda, por favor.',
      learnerGender: 'male',
    });
    assert.equal(r.verdict, 'correct');
    assert.equal(r.source, 'code');
  });

  it('maps football chat to chat without LLM', async () => {
    const lesson = newLessonState(samplePlan);
    const task = lesson.plan.tasks[0]!;
    const r = await judgeLessonAnswer({
      lesson,
      task,
      learnerText: 'امبارح اتفرجت على ماتش بنفيكا',
      learnerGender: 'male',
    });
    assert.equal(r.verdict, 'chat');
    assert.equal(r.source, 'code');
  });

  it('maps Arabic task attempt to arabic_answer', async () => {
    const lesson = newLessonState(samplePlan);
    const task = lesson.plan.tasks[0]!;
    const r = await judgeLessonAnswer({
      lesson,
      task,
      learnerText: 'لف يمين في أول شارع',
      learnerGender: 'male',
    });
    assert.equal(r.verdict, 'off_task');
    assert.equal(r.off_task_reason, 'arabic_answer');
    assert.equal(r.source, 'code');
  });
});

describe('v2 chat lesson · cafe scorer (SP4)', () => {
  it('«Uma café, por favor.» → correct_fixed and advances', async () => {
    const plan = planFromBank('cafe', 0);
    assert.ok(plan);
    const lesson = newLessonState(plan!);
    const task = lesson.plan.tasks[0]!;
    const r = await judgeLessonAnswer({
      lesson,
      task,
      learnerText: 'Queria uma café, por favor.',
      learnerGender: 'male',
      scoreOpts: {
        llm: async () => ({
          errors: [{ type: 'agreement', words: ['uma', 'um'] }],
          corrected_tl: 'Um café, por favor.',
          feedback_eg: 'um مش uma عشان café مذكر',
        }),
      },
    });
    assert.equal(r.verdict, 'correct_fixed');
    assert.equal(r.corrected_tl, 'Um café, por favor.');
    assert.ok((r.score ?? 0) >= 80);
    const adv = advanceLesson(lesson, r, 'Queria uma café, por favor.');
    assert.equal(adv.lesson.task_index, 1);
    assert.equal(adv.showFixCard, true);
    assert.equal(adv.lesson.repeat, null);
  });

  it('«Um chá, por favor.» for café task → wrong_meaning (no advance)', async () => {
    const plan = planFromBank('cafe', 0);
    assert.ok(plan);
    const lesson = newLessonState(plan!);
    const task = lesson.plan.tasks[0]!;
    const r = await judgeLessonAnswer({
      lesson,
      task,
      learnerText: 'Um chá, por favor.',
      learnerGender: 'male',
      scoreOpts: {
        llm: async () => ({
          errors: [{ type: 'wrong_item', words: ['chá', 'café'] }],
          corrected_tl: 'Um café, por favor.',
          feedback_eg: 'المطلوب قهوة مش شاي',
        }),
      },
    });
    assert.equal(r.verdict, 'wrong_meaning');
    if (r.score != null) assert.ok(r.score < 80);
    const adv = advanceLesson(lesson, r, 'Um chá, por favor.');
    assert.equal(adv.lesson.task_index, 0);
    assert.equal(adv.showFixCard, false);
  });
});

describe('v2 chat lesson · cafe bank', () => {
  it('B2 T2 situation uses بلبن not بحليب', () => {
    const plan = planFromBank('cafe', 1);
    assert.ok(plan);
    const t2 = plan!.tasks[1];
    assert.match(t2.eg, /بلبن/);
    assert.doesNotMatch(t2.eg, /بحليب/);
    const leite = plan!.items.find((it) => /leite/i.test(it.tl));
    assert.equal(leite?.eg, 'بلبن');
  });
});

describe('v2 chat lesson · strip meta', () => {
  it('drops meta card lines', () => {
    const out = stripLessonReplyNoise(
      'تمام.\nهيجيلك كارت دلوقتي\nجرّب تقول.',
    );
    assert.doesNotMatch(out, /هيجيلك/);
  });

  it('drops echoed guided templates and card meta', () => {
    const out = stripLessonReplyNoise(
      [
        guidedIntroLine('الاتجاهات'),
        'على اليمين = <pt>à direita</pt>',
        GUIDED_PRACTICE_CUE,
        'قول الكلمة الصحيحة لما يظهر في الكارت',
        'ليه à زي على + الـ؟',
      ].join('\n'),
    );
    assert.doesNotMatch(out, /خلينا الأول/);
    assert.doesNotMatch(out, /نستخدمهم سوا/);
    assert.doesNotMatch(out, /الكلمة الصحيحة/);
    assert.match(out, /ليه/);
  });
});

describe('v2 chat lesson · guided lines', () => {
  it('builds teach-start order: intro → items → why → practice', () => {
    const text = buildTeachStartGuidedLines({
      topicEg: 'الاتجاهات',
      items: samplePlan.items,
      whyLine: 'ليه à زي على؟',
    });
    const lines = text.split('\n');
    assert.equal(lines[0], guidedIntroLine('الاتجاهات'));
    assert.match(lines[1]!, /=\s*<pt>/);
    assert.equal(lines.at(-2), 'ليه à زي على؟');
    assert.equal(lines.at(-1), GUIDED_PRACTICE_CUE);
  });

  it('bank blocks carry title_eg', () => {
    const b0 = planFromBank('directions', 0);
    assert.equal(b0?.title_eg, 'يمين وشمال');
    assert.equal(
      guidedTransitionLine(b0!.title_eg),
      'خلينا ننتقل لـ يمين وشمال',
    );
  });
});

describe('v2 chat output fixes', () => {
  it('fixes um bica and Trabajas', () => {
    assert.match(
      applyChatOutputFixes('Queres um bica? Trabajas aqui?'),
      /uma bica/,
    );
  });

  it('strips endearments but keeps يا عمر / يا سيدي', () => {
    const out = applyChatOutputFixes(
      'يا حبيبي إزيك يا عمر؟ يا عمري كمل. يا سيدي تمام.',
    );
    assert.doesNotMatch(out, /حبيبي|عمري/);
    assert.match(out, /يا عمر/);
    assert.match(out, /يا سيدي/);
  });

  it('fixes affirmative proclisis to enclisis', () => {
    assert.equal(
      applyChatOutputFixes('Depois me dizes o que achaste.'),
      'Depois dizes-me o que achaste.',
    );
    assert.equal(
      applyChatOutputFixes('Depois me contas.'),
      'Depois contas-me.',
    );
    assert.equal(applyChatOutputFixes('Me dizes amanhã.'), 'Dizes-me amanhã.');
  });

  it('leaves legitimate proclisis after não / que', () => {
    assert.equal(
      findAffirmativeProclisis('Não me digas isso.'),
      null,
    );
    assert.equal(
      applyChatOutputFixes('Não me digas isso.'),
      'Não me digas isso.',
    );
    assert.equal(
      applyChatOutputFixes('O que me dizes agora?'),
      'O que me dizes agora?',
    );
  });
});
