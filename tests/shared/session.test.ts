import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  NourSessionStartResponseSchema,
  NourSessionStateResponseSchema,
  asNourSessionStreamEvent,
  extractTranslationAr,
  isArabicTranslationLine,
  sessionPtLines,
  sessionPtTextForAudio,
  sessionTranslationFor,
} from '../../packages/shared/src/index.ts';

const root = process.cwd();

describe('shared session contracts', () => {
  it('parses start and state responses with optional topic titles', () => {
    const start = NourSessionStartResponseSchema.safeParse({
      session_id: 's1',
      topic: 'seasons',
      topic_title_eg: 'فصول السنة',
      topic_title_tl: 'as estações do ano',
      status: 'active',
      messages: [
        {
          role: 'assistant',
          text: '<pt>Como está o tempo hoje?</pt>\nالجو النهارده إزاي؟',
          translation_ar: 'الجو النهارده إزاي؟',
        },
      ],
    });
    assert.equal(start.success, true);

    const state = NourSessionStateResponseSchema.safeParse({
      topic_title_eg: 'فصول السنة',
      session: {
        id: 's1',
        topic: 'seasons',
        status: 'closed',
        messages: [],
        end_summary: {
          used: ['está calor', 'o inverno'],
          heard: [],
          recalled: [],
          weak_points: [],
          next_topic: 'roupa de inverno',
        },
      },
    });
    assert.equal(state.success, true);
  });

  it('parses SSE stream events', () => {
    assert.deepEqual(asNourSessionStreamEvent({ type: 'delta', text: 'Olá' }), {
      type: 'delta',
      text: 'Olá',
    });
    const done = asNourSessionStreamEvent({
      type: 'done',
      reply: '<pt>Olá</pt>',
      translation_ar: 'أهلاً',
      status: 'active',
      correction: null,
    });
    assert.equal(done?.type, 'done');
    assert.deepEqual(
      asNourSessionStreamEvent({ type: 'error', message: 'boom' }),
      { type: 'error', message: 'boom' },
    );
    assert.equal(asNourSessionStreamEvent({ type: 'unknown' }), null);
  });
});

describe('shared session translation helpers', () => {
  it('handles normal and correction Arabic translation lines', () => {
    assert.equal(isArabicTranslationLine('أيوة، الجو حار.'), true);
    assert.equal(
      isArabicTranslationLine(
        'تقريبًا. مش "<pt>o invérno</pt>". هي "<pt>o inverno</pt>". كرر: <pt>o inverno</pt>.',
      ),
      true,
    );
    assert.equal(
      isArabicTranslationLine(
        '<pt>Sim, está calor.</pt> "حر" <pt>em português é "está calor".</pt>',
      ),
      false,
    );

    const normal = [
      '<pt>Sim, está calor.</pt> "حر" <pt>em português é "está calor".</pt>',
      '<pt>Repete: está calor.</pt>',
      'أيوة، الجو حار. "حر" بالبرتغالي "está calor". كرر: está calor.',
    ].join('\n');
    assert.equal(
      extractTranslationAr(normal),
      'أيوة، الجو حار. "حر" بالبرتغالي "está calor". كرر: está calor.',
    );
    assert.equal(
      sessionPtTextForAudio(normal),
      'Sim, está calor. em português é "está calor". Repete: está calor.',
    );
    assert.equal(
      sessionPtLines(normal).some((l) => /[\u0600-\u06FF]|<\/?pt>/i.test(l.text)),
      false,
    );

    const inverno = [
      '<pt>Quase. Não é "o invérno". É "o inverno".</pt>',
      '<pt>Repete: o inverno.</pt>',
      'تقريبًا. مش "<pt>o invérno</pt>". هي "<pt>o inverno</pt>". كرر: <pt>o inverno</pt>.',
    ].join('\n');
    assert.deepEqual(
      sessionPtLines(inverno).map((l) => l.text),
      ['Quase. Não é "o invérno". É "o inverno".', 'Repete: o inverno.'],
    );
    assert.equal(
      sessionTranslationFor({ text: inverno, translation_ar: null }),
      'تقريبًا. مش "o invérno". هي "o inverno". كرر: o inverno.',
    );

    const neve = [
      '<pt>Quase. Não é "a néve". É "a neve".</pt>',
      '<pt>Repete: a neve.</pt>',
      'تقريبًا. مش "<pt>a néve</pt>". هي "<pt>a neve</pt>". كرر: <pt>a neve</pt>.',
    ].join('\n');
    assert.deepEqual(
      sessionPtLines(neve).map((l) => l.text),
      ['Quase. Não é "a néve". É "a neve".', 'Repete: a neve.'],
    );
    assert.equal(
      sessionTranslationFor({ text: neve, translation_ar: 'ترجمة صريحة.' }),
      'ترجمة صريحة.',
    );
  });
});

describe('mobile Nour session parity wiring', () => {
  it('wires Talk tab, root layout, screen route, and NourSessionScreen', () => {
    const talkTab = readFileSync(
      path.join(root, 'apps/mobile/app/(tabs)/talk.tsx'),
      'utf8',
    );
    assert.match(talkTab, /\/talk\/session/);
    assert.match(talkTab, /talk\.session/);

    const layout = readFileSync(
      path.join(root, 'apps/mobile/app/_layout.tsx'),
      'utf8',
    );
    assert.match(layout, /name="talk\/session"/);

    const route = readFileSync(
      path.join(root, 'apps/mobile/app/talk/session.tsx'),
      'utf8',
    );
    assert.match(route, /NourSessionScreen/);

    const screen = readFileSync(
      path.join(root, 'apps/mobile/src/talk/NourSessionScreen.tsx'),
      'utf8',
    );
    assert.match(screen, /\/api\/v2\/session\/start/);
    assert.match(screen, /\/api\/v2\/session\/state/);
    assert.match(screen, /streamNourSessionTurn/);
    assert.match(screen, /ChatModePill/);
    assert.match(screen, /VoiceStage/);
    assert.match(screen, /TalkComposer/);
    assert.match(screen, /TalkHeader/);
    assert.match(screen, /autoDetectLanguage/);
    assert.match(screen, /showAccents/);
    assert.doesNotMatch(screen, /#[0-9a-fA-F]{3,8}/);

    const streamHelper = readFileSync(
      path.join(root, 'apps/mobile/src/talk/streamNourSessionTurn.ts'),
      'utf8',
    );
    assert.match(streamHelper, /\/api\/v2\/session\/turn/);
    assert.match(streamHelper, /readSseStream/);
    assert.match(streamHelper, /parseSseChunk/);
  });
});
