import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, it } from 'node:test';
import type { V2User } from '../lib/v2/auth/types';
import {
  filterSessionReply,
  sanitizeSessionPtTags,
} from '../lib/v2/session/filters';
import {
  clearMemoryNotebooks,
  saveNourNotebook,
} from '../lib/v2/session/notebook';
import {
  runNourTurn,
  startNourSession,
} from '../lib/v2/session/orchestrator';
import {
  buildSessionModelInput,
} from '../lib/v2/session/prompt';
import {
  cutPortugueseLine,
  extractTranslationAr,
  hasTeachingPrompt,
  insertBeforeTranslationLine,
  knownSessionWords,
  namedCityWithoutLearner,
  nourInlineCorrection,
  stripInventedPlaceClaims,
} from '../lib/v2/session/quality';
import {
  routeInstruction,
  sessionRoute,
} from '../lib/v2/session/route';
import type { SessionStreamInput, SessionStreamResult } from '../lib/v2/session/stream';
import { clearMemorySessions } from '../lib/v2/session/store';
import {
  sessionPtLines,
  sessionPtTextForAudio,
  sessionTranslationFor,
} from '../components/v2/session/sessionDisplayHelpers';
import { isArabicTranslationLine } from '../lib/v2/session/translationLine';
import { clearTopicMapCache } from '../lib/v2/session/topicMap';
import type { NourSession } from '../lib/v2/session/types';

process.env.V2_SESSION_MEMORY_STORE = '1';

function user(id = 'nour-n12'): V2User {
  return { id, name: 'Omar', gender: 'm' } as V2User;
}

function metricsFor(input: SessionStreamInput): SessionStreamResult['metrics'] {
  return {
    model: input.modelId,
    route: input.route,
    input_tokens: 40,
    output_tokens: 12,
    cached_input_tokens: 0,
    ttft_ms: 4,
    total_ms: 8,
    cost_usd: 0,
  };
}

function stubStream(reply: string | ((input: SessionStreamInput, n: number) => string)) {
  let n = 0;
  return async (input: SessionStreamInput): Promise<SessionStreamResult> => {
    n += 1;
    const text = typeof reply === 'function' ? reply(input, n) : reply;
    return { text, metrics: metricsFor(input) };
  };
}

const noImage = async () => new Map<string, { key: string; url: string }>();

function deps(
  stream: ReturnType<typeof stubStream>,
  extra: Record<string, unknown> = {},
) {
  return {
    learnerLine: 'Learner: Omar',
    imageLookup: noImage,
    correct: async () => null,
    stream,
    ...extra,
  };
}

function portugueseHeavy(reply: string): boolean {
  const stripped = reply.replace(/<[^>]+>/g, '');
  const latin = (stripped.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) ?? []).length;
  const arabic = (stripped.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > arabic;
}

function egyptianLines(reply: string): string[] {
  return reply
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => isArabicTranslationLine(line));
}

function emptySession(id: string): NourSession {
  return {
    id,
    user_id: id,
    topic: 'seasons',
    layer_index: 0,
    messages: [],
    status: 'active',
    word_facts: [],
    corrections: [],
    events: [],
    notebook: {
      summary: '',
      learner_facts: [],
      block_plan: { focus: 'x', introduce: [], recall: [], revisit: null },
      style_notes: [],
    },
    metrics: [],
    director_logs: [],
    drops: [],
    end_summary: null,
    day_key: '2026-12-21',
    day_learner_count: 1,
    nour_reply_count: 0,
    not_understood_in_block: 0,
    arabic_only_streak: 0,
    last_director_message_index: 0,
    pending_director: null,
    pending_director_decision: null,
    pending_director_log: null,
    director_skip_streak: 0,
    recall_armed_at: null,
    weak_points_written: false,
    follow_up: false,
    blocks_in_layer: 0,
  };
}

describe('nour session N12 — Arabic accept → repeat → correct → next', () => {
  beforeEach(() => {
    clearMemorySessions();
    clearMemoryNotebooks();
    clearTopicMapCache();
  });

  it('session rules and react_arabic instruction cover the teach loop', () => {
    const prompt = readFileSync(
      join(process.cwd(), 'content/v2/chat/nour.session.md'),
      'utf8',
    );
    assert.match(prompt, /Accept the meaning|accept the meaning|answers in Arabic/i);
    assert.match(prompt, /Quase\. Não é/);
    assert.match(prompt, /full translation|ALWAYS translate|do translate/i);
    assert.match(prompt, /Do not ask for his name, country/);
    assert.match(prompt, /Only continue to the next concept|move to the next word/i);
    assert.match(prompt, /Never nest/);
    assert.match(prompt, /OVERRIDE/i);
    assert.match(prompt, /está calorro/);

    const instruction = routeInstruction('react_arabic') ?? '';
    assert.match(instruction, /Accept the meaning as valid/i);
    assert.match(instruction, /Portuguese equivalent/i);
    assert.match(instruction, /Repete/i);
    assert.match(instruction, /Do not move to a new concept/i);
    assert.match(instruction, /Egyptian Arabic line/i);
    const chatInstruction = routeInstruction('chat') ?? '';
    assert.match(chatInstruction, /Quase/i);
    assert.match(chatInstruction, /accents/i);
    assert.match(chatInstruction, /Egyptian Arabic line/i);
    assert.equal(sessionRoute('حر'), 'react_arabic');
  });

  it('buildSessionModelInput injects session rules and per-turn route instructions', async () => {
    const learner = user('prompt-check');
    const session = await startNourSession({
      user: learner,
      topic: 'seasons',
      fresh: true,
    });
    const map = (await import('../lib/v2/session/topicMap')).loadTopicMap('seasons');
    const arInput = buildSessionModelInput({
      session: {
        ...session,
        messages: [...session.messages, { role: 'user', text: 'حر', at: new Date().toISOString() }],
      },
      map,
      learnerLine: 'Learner: Omar',
      teach: false,
      route: 'react_arabic',
    });
    assert.match(arInput.system, /OVERRIDE/);
    assert.match(arInput.system, /Quase\. Não é/);
    const lastArBlock = arInput.messages.at(-1)?.content ?? '';
    assert.match(lastArBlock, /Accept the meaning as valid/i);
    assert.match(lastArBlock, /está calor/i);

    const chatInput = buildSessionModelInput({
      session: {
        ...session,
        messages: [...session.messages, { role: 'user', text: 'está calorro', at: new Date().toISOString() }],
      },
      map,
      learnerLine: 'Learner: Omar',
      teach: false,
      route: 'chat',
    });
    const lastChatBlock = chatInput.messages.at(-1)?.content ?? '';
    assert.match(lastChatBlock, /Quase\. Não é/);
    assert.match(lastChatBlock, /Do not introduce a new word/i);
  });

  it('fresh start uses the weather opening even when a notebook exists', async () => {
    const learner = user('fresh-open');
    await saveNourNotebook({
      user_id: learner.id,
      topic: 'seasons',
      learner_facts: [{ text: 'gosta do inverno', source_index: 1 }],
      word_facts: [],
      weak_points: [],
      where_we_stopped: 'falámos do verão',
      last_session_id: 'prior',
      last_layer_id: 'L1',
      learner_sentences: ['Gosto do inverno'],
    });
    const follow = await startNourSession({
      user: learner,
      topic: 'seasons',
      deps: {
        opening: async () =>
          JSON.stringify({
            opening:
              '<pt>Olá de novo!</pt>\n<pt>Da última vez falámos sobre o verão.</pt>\nنكمل؟',
            facts_used: ['gosta do inverno'],
          }),
      },
    });
    assert.match(follow.messages[0]?.text ?? '', /última|verão|نكمل/i);

    const fresh = await startNourSession({
      user: learner,
      topic: 'seasons',
      fresh: true,
    });
    assert.match(fresh.messages[0]?.text ?? '', /Como está o tempo hoje\?/);
    assert.match(fresh.messages[0]?.text ?? '', /Está calor ou frio\?/);
    assert.match(fresh.messages[0]?.text ?? '', /الجو النهارده إزاي/);
    assert.equal(fresh.follow_up, false);
  });

  it('sanitizes nested pt tags in the stored reply', () => {
    const nested =
      '<pt>Quase. Não é "calorro". É <pt>calor</pt>. <pt>Repete</pt>: <pt>calor</pt>.</<pt>pt</pt>>\nتقريبًا.';
    const cleaned = sanitizeSessionPtTags(nested);
    assert.doesNotMatch(cleaned, /<pt>[^<\n]*<pt>/i);
    assert.doesNotMatch(cleaned, /<\/\s*</);
    assert.match(cleaned, /Quase/);
    assert.match(cleaned, /calor/);
    const filtered = filterSessionReply(nested, false, {
      allowOneEgyptian: true,
    });
    assert.doesNotMatch(filtered.text, /<pt>[^<\n]*<pt>/i);
    assert.doesNotMatch(filtered.text, /<\/\s*</);
    assert.match(filtered.text, /Quase/);
    const plain = filtered.text.replace(/<\/?pt>/gi, '');
    assert.doesNotMatch(plain, /<\/?pt>/i);
  });

  it('keeps a No Egito teaching line', () => {
    const session = emptySession('egito');
    const reply =
      '<pt>No Egito está calor no verão.</pt>\n<pt>Diz: o verão?</pt>\nفي مصر الجو حر في الصيف.';
    const stripped = stripInventedPlaceClaims(reply, session);
    assert.equal(stripped.markers.length, 0);
    assert.match(stripped.text, /No Egito está calor/i);
  });

  it('suppresses the correction card when Nour already corrected inline', async () => {
    const learner = user('quase-card');
    const session = await startNourSession({
      user: learner,
      topic: 'seasons',
      fresh: true,
    });
    const quase = [
      '<pt>Quase. Não é "está calorro". É "está calor".</pt>',
      '<pt>Repete: está calor?</pt>',
      'تقريبًا. مش الغلط. هي زي اللي فوق. كرر تاني؟',
    ].join('\n');
    assert.equal(nourInlineCorrection(quase), true);
    const result = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'está calorro',
      deps: deps(stubStream(quase), {
        correct: async () => ({
          severity: 'error',
          corrected_tl: 'está calor',
          original: 'está calorro',
          note_eg: 'الكلمة هي calor',
          ar: 'يعني الجو يكون حار',
        }),
      }),
    });
    assert.match(result.reply, /Quase/i);
    assert.doesNotMatch(result.reply, /inverno|verão/i);
    const lastUser = [...result.session.messages]
      .reverse()
      .find((message) => message.role === 'user');
    assert.equal(lastUser?.correction ?? null, null);
    assert.ok(
      result.session.drops.some((drop) => drop.reason === 'card_suppressed'),
    );
  });

  it('accepts Arabic, corrects a bad repeat, then advances to inverno', async () => {
    const learner = user('seasons-flow');
    const session = await startNourSession({
      user: learner,
      topic: 'seasons',
      fresh: true,
    });
    assert.match(
      session.messages[0]?.text ?? '',
      /Como está o tempo hoje/,
    );

    const acceptReply = [
      '<pt>Sim, está calor. "حر" em português é "está calor".</pt>',
      '<pt>Repete: está calor?</pt>',
      'أيوة، الجو حر. حر بالبرتغالي زي اللي فوق. كرر اللي فوق؟',
    ].join('\n');

    const correctReply = [
      '<pt>Quase. Não é "está calorro". É "está calor".</pt>',
      '<pt>Repete: está calor?</pt>',
      'تقريبًا. مش الكلمة الغلط. هي زي اللي فوق. كرر تاني؟',
    ].join('\n');

    const nextReply = [
      '<pt>Muito bem. Agora o inverno. No inverno está frio.</pt>',
      '<pt>Diz: o inverno.</pt>',
      'كويس أوي. دلوقتي الشتاء. في الشتاء الجو بيبقى برد. قول: o inverno.',
    ].join('\n');

    const stream = stubStream((_input, n) => {
      if (n === 1) return acceptReply;
      if (n === 2) return correctReply;
      return nextReply;
    });

    const t1 = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'حر',
      deps: deps(stream),
    });
    assert.equal(t1.metrics?.reason, 'react_arabic');
    assert.ok(portugueseHeavy(t1.reply));
    assert.equal(egyptianLines(t1.reply).length, 1);
    assert.match(t1.reply, /está calor/i);
    assert.match(t1.reply, /Repete/i);
    assert.match(t1.reply, /[\u0600-\u06FF]/);

    const t2 = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'está calorro',
      deps: deps(stream),
    });
    assert.equal(t2.metrics?.reason, 'chat');
    assert.ok(portugueseHeavy(t2.reply));
    assert.equal(egyptianLines(t2.reply).length, 1);
    assert.match(t2.reply, /está calorro/i);
    assert.match(t2.reply, /está calor/i);
    assert.match(t2.reply, /Quase|Não é/i);
    assert.match(t2.reply, /Repete/i);
    assert.doesNotMatch(t2.reply, /inverno/i);

    const t3 = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'está calor',
      deps: deps(stream),
    });
    assert.equal(t3.metrics?.reason, 'chat');
    assert.ok(portugueseHeavy(t3.reply));
    assert.equal(egyptianLines(t3.reply).length, 1);
    assert.match(t3.reply, /inverno/i);
    assert.match(t3.reply, /Muito bem|Agora/i);
    assert.match(t3.reply, /[\u0600-\u06FF]/);
  });

  it('does not append an extra question after Repete:/Diz: and separates translation_ar cleanly', async () => {
    assert.equal(hasTeachingPrompt('<pt>Repete: está calor.</pt>'), true);
    assert.equal(hasTeachingPrompt('<pt>Diz: o inverno.</pt>'), true);
    assert.equal(hasTeachingPrompt('<pt>Diz os dois.</pt>'), true);
    assert.equal(hasTeachingPrompt('<pt>Está frio.</pt>'), false);

    assert.equal(
      extractTranslationAr(
        '<pt>Sim, está calor.</pt>\nأيوة، الجو حار. كرر: <pt>está</pt> <pt>calor</pt>.',
      ),
      'أيوة، الجو حار. كرر: está calor.',
    );
    // Correction translation lines often have more Latin chars than Arabic chars
    assert.equal(
      extractTranslationAr(
        '<pt>Quase. Não é "o invérno". É "o inverno".</pt>\n<pt>Repete: o inverno.</pt>\nتقريبًا. مش "<pt>o invérno</pt>". هي "<pt>o inverno</pt>". كرر: <pt>o inverno</pt>.',
      ),
      'تقريبًا. مش "o invérno". هي "o inverno". كرر: o inverno.',
    );
    assert.equal(
      extractTranslationAr(
        '<pt>Quase. Não é "a néve". É "a neve".</pt>\n<pt>Repete: a neve.</pt>\nتقريبًا. مش "<pt>a néve</pt>". هي "<pt>a neve</pt>". كرر: <pt>a neve</pt>.',
      ),
      'تقريبًا. مش "a néve". هي "a neve". كرر: a neve.',
    );
    assert.equal(
      insertBeforeTranslationLine(
        '<pt>Hoje está frio.</pt>\nالجو برد النهارده.',
        '<pt>Gostas do inverno?</pt>',
      ),
      '<pt>Hoje está frio.</pt>\n<pt>Gostas do inverno?</pt>\nالجو برد النهارده.',
    );

    const learner = user('no-extra-q');
    const session = await startNourSession({
      user: learner,
      topic: 'seasons',
      fresh: true,
    });
    const acceptReply = [
      '<pt>Sim, está calor.</pt> "حر" <pt>em português é "está calor".</pt>',
      '<pt>Repete: está calor.</pt>',
      'أيوة، الجو حار. "حر" بالبرتغالي "está calor". كرر: está calor.',
    ].join('\n');
    const t1 = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'حر',
      deps: deps(stubStream(acceptReply)),
    });
    assert.doesNotMatch(t1.reply, /Como está o tempo hoje\?|Hoje está frio\?/);
    assert.equal(
      t1.session.drops.some(
        (drop) => drop.reason === 'nu_no_pt_question' || drop.reason === 'added_question',
      ),
      false,
    );
    assert.equal(
      t1.translation_ar,
      'أيوة، الجو حار. "حر" بالبرتغالي "está calor". كرر: está calor.',
    );
    assert.doesNotMatch(t1.translation_ar ?? '', /<\/?pt>/i);
  });

  it('keeps complete inflected sentences and ignores بالبرتغالي in namedCityWithoutLearner', async () => {
    const learner = user('inflect-city');
    const session = await startNourSession({
      user: learner,
      topic: 'seasons',
      fresh: true,
    });
    const { loadTopicMap } = await import('../lib/v2/session/topicMap');
    const known = knownSessionWords(session, loadTopicMap('seasons', { fresh: true }));
    const cut = cutPortugueseLine(
      '<pt>Perfeito! A primavera e o outono são estações bonitas.</pt>',
      known,
    );
    assert.equal(cut.dropped, null);

    assert.equal(
      namedCityWithoutLearner('أيوة، "حر" بالبرتغالي "está calor".', session),
      null,
    );
    assert.equal(
      namedCityWithoutLearner('أنا بحب البرتغال.', session) != null,
      true,
    );
  });

  it('preserves full Arabic translation lines including questions and interleaved PT/EG pairs', async () => {
    // 1. Single translation line with statement + question (must not lose the Arabic question clause)
    const single = filterSessionReply(
      [
        '<pt>Sim, chove muito.</pt>',
        '<pt>Quando chove, usas o casaco?</pt>',
        'أيوة، بتمطر كتير. لما بتمطر، بتلبس المعطف؟',
      ].join('\n'),
      false,
      {
        allowOneEgyptian: true,
        preferPortugueseQuestion: true,
        preserveTranslationLine: true,
      },
    );
    assert.equal(
      extractTranslationAr(single.text),
      'أيوة، بتمطر كتير. لما بتمطر، بتلبس المعطف؟',
    );
    assert.equal(
      single.drops.some((drop) => drop.reason === 'extra_question'),
      false,
    );

    // 2. Interleaved PT -> EG -> PT -> EG pairs merge into one full translation line
    const interleaved = filterSessionReply(
      [
        '<pt>Diz: a chuva.</pt>',
        'قول: a chuva.',
        '<pt>Sim, chove muito?</pt>',
        'أيوة، بتمطر كتير؟',
      ].join('\n'),
      false,
      {
        allowOneEgyptian: true,
        preferPortugueseQuestion: true,
        preserveTranslationLine: true,
      },
    );
    assert.equal(
      extractTranslationAr(interleaved.text),
      'قول: a chuva. أيوة، بتمطر كتير؟',
    );

    // 3. Repeated praise opener is NOT stripped from a trailing translation line
    const learner = user('keep-full-tr');
    const session = await startNourSession({ user: learner, fresh: true });
    const stream = stubStream(
      [
        '<pt>Perfeito!</pt>',
        '<pt>Chove muito na tua cidade?</pt>',
        'ممتاز! بتمطر كتير في مدينتك؟',
      ].join('\n'),
    );
    const r1 = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'está calor',
      deps: deps(stream),
    });
    assert.equal(r1.translation_ar, 'ممتاز! بتمطر كتير في مدينتك؟');

    const r2 = await runNourTurn({
      user: learner,
      sessionId: session.id,
      text: 'a chuva',
      deps: deps(stream),
    });
    assert.equal(r2.translation_ar, 'ممتاز! بتمطر كتير في مدينتك؟');
    assert.equal(
      r2.session.drops.some((drop) => drop.reason === 'eg_opener_trimmed'),
      false,
    );
  });

  it('sessionDisplayHelpers strips Arabic lines for VoiceStage/TTS and resolves translations', () => {
    const normal = [
      '<pt>Sim, está calor.</pt> "حر" <pt>em português é "está calor".</pt>',
      '<pt>Repete: está calor.</pt>',
      'أيوة، الجو حار. "حر" بالبرتغالي "está calor". كرر: está calor.',
    ].join('\n');
    const ptLines = sessionPtLines(normal);
    assert.equal(ptLines.length, 2);
    assert.ok(ptLines.every((line) => line.kind === 'pt'));
    assert.equal(
      ptLines.some((line) => /[\u0600-\u06FF]|<\/?pt>/i.test(line.text)),
      false,
    );
    assert.equal(
      sessionPtTextForAudio(normal),
      'Sim, está calor. em português é "está calor". Repete: está calor.',
    );

    const correction = [
      '<pt>Quase. Não é "o invérno". É "o inverno".</pt>',
      '<pt>Repete: o inverno.</pt>',
      'تقريبًا. مش "<pt>o invérno</pt>". هي "<pt>o inverno</pt>". كرر: <pt>o inverno</pt>.',
    ].join('\n');
    assert.deepEqual(
      sessionPtLines(correction).map((line) => line.text),
      ['Quase. Não é "o invérno". É "o inverno".', 'Repete: o inverno.'],
    );
    assert.equal(
      sessionPtTextForAudio(correction),
      'Quase. Não é "o invérno". É "o inverno". Repete: o inverno.',
    );

    const neve = [
      '<pt>Quase. Não é "a néve". É "a neve".</pt>',
      '<pt>Repete: a neve.</pt>',
      'تقريبًا. مش "<pt>a néve</pt>". هي "<pt>a neve</pt>". كرر: <pt>a neve</pt>.',
    ].join('\n');
    assert.deepEqual(
      sessionPtLines(neve).map((line) => line.text),
      ['Quase. Não é "a néve". É "a neve".', 'Repete: a neve.'],
    );

    assert.equal(
      sessionTranslationFor({
        text: correction,
        translation_ar: 'ترجمة صريحة.',
      }),
      'ترجمة صريحة.',
    );
    assert.equal(
      sessionTranslationFor({ text: correction, translation_ar: null }),
      'تقريبًا. مش "o invérno". هي "o inverno". كرر: o inverno.',
    );
  });
});
