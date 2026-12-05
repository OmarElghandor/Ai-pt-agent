import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractTask,
  filterNonTeachReply,
  looksLikeTeachRecap,
  stripTaskTags,
} from '../lib/v2/chat/parsePtSpans';
import {
  findWrongGenderAddress,
  genderFromLearnerLine,
} from '../lib/v2/chat/genderAddress';
import {
  CHAT_HISTORY_LIMIT,
  TEACH_HISTORY_LIMIT,
  messagesForModel,
} from '../lib/v2/chat/historyWindow';
import {
  buildChatTrailerMessage,
  loadNourChatPrompt,
} from '../lib/v2/chat/promptFiles';
import {
  isExplainFollowUp,
  isExplanationTurn,
  isMostlyArabicScript,
  isPortugueseTeachRequest,
  isTeachTurn,
  priorTurnWasExplanation,
} from '../lib/v2/chat/teachRequest';
import { stripArabicInsidePt } from '../lib/v2/chat/lesson/stripMeta';
import { extractLastExplained } from '../lib/v2/chat/lastExplained';
import { shouldFireFreeTextCorrection } from '../lib/v2/convo/correction/shouldFire';
import { extractUsageTokenCounts } from '../lib/v2/chat/usageTokens';

describe('chat teach routing (§3.2b mostly-Arabic explain)', () => {
  it('treats mostly-Arabic messages as teach (incl. ازاي اقول…)', () => {
    assert.equal(
      isMostlyArabicScript('ازاي اقول اتجه يسارا ثم الي الامام'),
      true,
    );
    assert.equal(
      isTeachTurn({
        learnerText: 'ازاي اقول اتجه يسارا ثم الي الامام',
      }),
      true,
    );
    assert.equal(isTeachTurn({ learnerText: 'علّميني الاتجاهات' }), true);
  });

  it('keeps PT howto and why-questions (with ?), not bare porque', () => {
    assert.equal(isPortugueseTeachRequest('Como se diz metro?'), true);
    assert.equal(isPortugueseTeachRequest('Como digo «على طول»?'), true);
    assert.equal(isPortugueseTeachRequest('Porquê à e não a?'), true);
    assert.equal(isPortugueseTeachRequest('Por que é que é à?'), true);
    assert.equal(
      isPortugueseTeachRequest('Estou cansado porque trabalhei'),
      false,
    );
    assert.equal(
      isTeachTurn({ learnerText: 'Estou cansado porque trabalhei' }),
      false,
    );
    // Why word without ? is not a teach request
    assert.equal(isPortugueseTeachRequest('Não sei porquê'), false);
  });

  it('isExplanationTurn: mostly-Arabic (incl. bare day chat) → explain', () => {
    assert.equal(
      isExplanationTurn('انا قدام موظف محتاج اطلب اجازة'),
      true,
    );
    assert.equal(isExplanationTurn('إزاي أقول ممكن أدفع بالكارت؟'), true);
    assert.equal(isExplanationTurn('يعني إيه fixe؟'), true);
    // Bare Arabic day chat uses the explain SKU (§3.2b)
    assert.equal(isExplanationTurn('امبارح اتفرجت على ماتش'), true);
    // PT-only day chat stays off explain
    assert.equal(isExplanationTurn('Hoje trabalhei muito.'), false);
  });

  it('isExplanationTurn catches ايه معنى / معنى كلمة + Latin (incl. typos)', () => {
    assert.equal(isExplanationTurn('ايه معنى كلمة mesemo'), true);
    assert.equal(isExplanationTurn('معنى كلمة mesmo'), true);
    assert.equal(isExplanationTurn('يعني ايه mesmo'), true);
    assert.equal(isExplanationTurn('ايه معنى كلمة "fixe"'), true);
  });

  it('explain follow-ups: Arabic alone is explain; sticky for short cues', () => {
    // Mostly Arabic → explain without sticky
    assert.equal(isExplanationTurn('اكتبلي مثال'), true);
    assert.equal(isExplanationTurn('اكتبلي امثلة'), true);
    assert.equal(isExplainFollowUp('اكتبلي مثال'), true);
    assert.equal(isExplainFollowUp('اكتبلي امثلة'), true);
    assert.equal(isExplainFollowUp('نفس المعنى؟'), true);
    assert.equal(isExplainFollowUp('طب ودي mesma؟'), true);
    assert.equal(
      isExplanationTurn('اكتبلي مثال', { priorExplanation: true }),
      true,
    );
    assert.equal(
      isExplanationTurn('مثال تاني', { priorExplanation: true }),
      true,
    );
    assert.equal(isExplanationTurn('اشرح', { priorExplanation: true }), true);
    assert.equal(isExplanationTurn('وضّح', { priorExplanation: true }), true);
    assert.equal(
      isExplanationTurn('يعني إيه دي', { priorExplanation: true }),
      true,
    );
  });

  it('priorTurnWasExplanation walks sticky follow-up chains', () => {
    assert.equal(
      priorTurnWasExplanation([
        { role: 'user', text: 'ايه معنى كلمة mesemo' },
      ]),
      true,
    );
    assert.equal(
      priorTurnWasExplanation([
        { role: 'user', text: 'ايه معنى كلمة mesemo' },
        { role: 'assistant', text: 'قصدك mesmo 👍' },
        { role: 'user', text: 'اكتبلي مثال' },
      ]),
      true,
    );
    assert.equal(
      priorTurnWasExplanation([
        { role: 'user', text: 'امبارح اتفرجت على ماتش' },
      ]),
      true,
    );
  });

  it('stripArabicInsidePt drops Arabic letters inside <pt>', () => {
    assert.equal(
      stripArabicInsidePt('<pt>O mesmo é como نفس</pt>'),
      '<pt>O mesmo é como</pt>',
    );
    assert.equal(
      stripArabicInsidePt('<pt>Gostas do mesmo copo, عمر؟</pt>'),
      '<pt>Gostas do mesmo copo</pt>',
    );
  });

  it('isExplanationTurn catches الفرق / مش فاهم / quoted PT (F6 T4, F7 T1)', () => {
    assert.equal(
      isExplanationTurn('الفرق بين "ser" و"estar" إيه؟'),
      true,
    );
    assert.equal(
      isExplanationTurn('"Tenho de ir embora." مش فاهمها'),
      true,
    );
    assert.equal(isExplanationTurn('معناها إيه؟'), true);
    assert.equal(
      isExplanationTurn('"Já almoçaste?" ليه آخرها ste؟'),
      true,
    );
    assert.equal(
      shouldFireFreeTextCorrection({
        learnerText: '"Já almoçaste?" ليه آخرها ste؟',
      }),
      false,
    );
    assert.equal(
      shouldFireFreeTextCorrection({ learnerText: 'Ontem eu vai ao ginásio.' }),
      true,
    );
  });

  it('does not sticky-teach on open <task> alone', () => {
    const last =
      'يمين <pt>à direita</pt>.\n<task>قول بالبرتغالي إن الكافيه على اليمين.</task>';
    assert.equal(
      isTeachTurn({
        learnerText: 'O café está à direita.',
        lastAssistantText: last,
      }),
      false,
    );
  });

  it('extracts and strips <task>', () => {
    const raw =
      '<pt>Isso!</pt>\n<task>إنت في الشارع. قول إن الصيدلية على الشمال.</task>';
    assert.equal(
      extractTask(raw),
      'إنت في الشارع. قول إن الصيدلية على الشمال.',
    );
    assert.equal(stripTaskTags(raw), '<pt>Isso!</pt>');
  });

  it('filterNonTeachReply strips hallucinated <task>', () => {
    const raw =
      '<pt>Olá!</pt>\n<task>قول مرحبا.</task>';
    const filtered = filterNonTeachReply(raw, false);
    assert.equal(extractTask(filtered), null);
    assert.match(filtered, /Olá/);
  });

  it('detects teach recap without task', () => {
    assert.equal(
      looksLikeTeachRecap(
        'دلوقتي تقدر تقول يمين وشمال. عايز تتعلم إيه تاني؟',
      ),
      true,
    );
    assert.equal(
      looksLikeTeachRecap(
        'كده إنت بقيت تعرف تقول à direita. عايز نتعلم إزاي تسأل فين ولا نسيبها لبكرة؟',
      ),
      true,
    );
    assert.equal(
      looksLikeTeachRecap(
        'يمين <pt>à direita</pt>.\n<task>قول يمين.</task>',
      ),
      false,
    );
  });

  it('extractLastExplained captures word and taxi sentence', () => {
    const mesmo = extractLastExplained(
      'ايه معنى كلمة mesemo',
      'قصدك mesmo 👍\n١) نفسي — <pt>Eu mesmo fiz isso.</pt> = أنا نفسي عملت كده',
    );
    assert.equal(mesmo?.item, 'mesmo');
    assert.ok(mesmo?.learner_wanted);

    const taxi = extractLastExplained(
      'عايز أقول لسواق تاكسي عايز أنزل هنا',
      [
        'هنبني الجملة كده:',
        '<pt>Pode</pt> = ممكن',
        '<pt>parar aqui</pt> = توقف هنا',
        '<pt>Pode parar aqui, por favor.</pt>',
        'عايز تجربها؟',
      ].join('\n'),
    );
    assert.equal(taxi?.item, 'Pode parar aqui, por favor.');
    assert.match(taxi?.learner_wanted ?? '', /تاكسي|أنزل|انزل/);
  });

  it('teach history window is 6; chat stays at 30', () => {
    assert.equal(TEACH_HISTORY_LIMIT, 6);
    assert.equal(CHAT_HISTORY_LIMIT, 30);
    const msgs = Array.from({ length: 40 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      text: `m${i}`,
      at: new Date(0).toISOString(),
    }));
    assert.equal(messagesForModel(msgs, TEACH_HISTORY_LIMIT).length, 6);
    assert.equal(messagesForModel(msgs).length, 30);
    assert.equal(messagesForModel(msgs, TEACH_HISTORY_LIMIT)[0]?.content, 'm34');
  });

  it('loads chat trailer with app-not-learner prefix', () => {
    const chatMd = loadNourChatPrompt();
    assert.match(chatMd, /CHAT TURN/);
    assert.match(chatMd, /Don't comment on how they said it/);
    const trailer = buildChatTrailerMessage(chatMd);
    assert.match(trailer, /not the learner/);
    assert.match(trailer, /CHAT TURN/);
  });

  it('extractUsageTokenCounts prefers inputTokenDetails.cacheReadTokens', () => {
    const counts = extractUsageTokenCounts({
      inputTokens: 1000,
      outputTokens: 40,
      cachedInputTokens: 1,
      inputTokenDetails: {
        cacheReadTokens: 800,
        noCacheTokens: 200,
      },
      raw: {
        prompt_tokens: 1000,
        prompt_tokens_details: { cached_tokens: 50 },
      },
    });
    assert.equal(counts.cachedInputTokens, 800);
    assert.equal(counts.uncachedInputTokens, 200);
    assert.equal(counts.inputTokens, 1000);

    const fromLegacy = extractUsageTokenCounts({
      inputTokens: 500,
      cachedInputTokens: 100,
    });
    assert.equal(fromLegacy.cachedInputTokens, 100);
    assert.equal(fromLegacy.uncachedInputTokens, 400);

    const fromRaw = extractUsageTokenCounts({
      inputTokens: 500,
      raw: { prompt_tokens_details: { cached_tokens: 300 } },
    });
    assert.equal(fromRaw.cachedInputTokens, 300);
    assert.equal(fromRaw.uncachedInputTokens, 200);
  });

  it('flags wrong-gender address forms', () => {
    assert.equal(
      genderFromLearnerLine('Learner: Omar, gender male, level A1.'),
      'male',
    );
    assert.deepEqual(
      findWrongGenderAddress('صاحبك واقف معاكي', 'male'),
      ['معاكي'],
    );
    assert.deepEqual(
      findWrongGenderAddress('إنتي عايزة تتعلمي', 'male').sort(),
      ['إنتي', 'عايزة'].sort(),
    );
    assert.ok(
      findWrongGenderAddress('إنت عايز تتعلم', 'female').length >= 1,
    );
    assert.deepEqual(
      findWrongGenderAddress('إنت عايز تتعلم', 'male'),
      [],
    );
  });
});
