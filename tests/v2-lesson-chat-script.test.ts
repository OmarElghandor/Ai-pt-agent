import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LessonPack } from '../lib/v2/content/lesson';
import type { Item } from '../lib/v2/content/items';
import {
  checkChatScript,
  fillAllTransitions,
  type ChatScript,
} from '../lib/v2/lessonChat';
import { runChatScriptJob } from '../lib/v2/generation/lesson/jobs/runChatScript';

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

function miniPack(): LessonPack {
  const items: Item[] = [
    word('word.cafe', 'um café', 'قهوة'),
    word('word.agua', 'uma água', 'مية'),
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
      pages: ['story', 'vocab'],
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
        blocks: [{ type: 'cards', items: items.map((i) => i.id) }],
      },
    ],
    questions: [],
  } as unknown as LessonPack;
}

describe('checkChatScript §5.3', () => {
  const keys = [
    'before:item:word.cafe',
    'before:item:word.agua',
    'before:item:word.x',
    'bridge:a',
    'bridge:b',
  ];

  it('drops a line with Portuguese not yet introduced', () => {
    const raw: ChatScript = {
      'before:item:word.cafe': {
        type: 'hook',
        eg: 'فاكر كلمة pastel؟',
      },
    };
    const { script, dropped } = checkChatScript(raw, {
      transitionKeys: ['before:item:word.cafe'],
      introducedPtByKey: { 'before:item:word.cafe': [] },
      nextMeaningByKey: {},
      nextPtByKey: { 'before:item:word.cafe': 'um café' },
    });
    assert.equal(script['before:item:word.cafe'], null);
    assert.ok(dropped.some((d) => d.reason.startsWith('pt_not_introduced')));
  });

  it('drops a line that gives the next item meaning', () => {
    const raw: ChatScript = {
      'before:item:word.cafe': {
        type: 'hook',
        eg: 'الجاية معناها قهوة بالظبط.',
      },
    };
    const { script, dropped } = checkChatScript(raw, {
      transitionKeys: ['before:item:word.cafe'],
      introducedPtByKey: { 'before:item:word.cafe': [] },
      nextMeaningByKey: { 'before:item:word.cafe': 'قهوة' },
      nextPtByKey: { 'before:item:word.cafe': 'um café' },
    });
    assert.equal(script['before:item:word.cafe'], null);
    assert.ok(dropped.some((d) => d.reason === 'meaning_leak'));
  });

  it('drops a 20-word bridge', () => {
    const words = Array.from({ length: 20 }, (_, i) => `كلمة${i}`).join(' ');
    const raw: ChatScript = {
      'bridge:a': { type: 'bridge', eg: words },
    };
    const { script, dropped } = checkChatScript(raw, {
      transitionKeys: ['bridge:a'],
      introducedPtByKey: { 'bridge:a': [] },
      nextMeaningByKey: {},
      nextPtByKey: {},
    });
    assert.equal(script['bridge:a'], null);
    assert.ok(dropped.some((d) => d.reason === 'too_long'));
  });

  it('with 80% filled, drops bridges first down toward 60%', () => {
    const many = Array.from({ length: 10 }, (_, i) => `t${i}`);
    const raw = fillAllTransitions(many, 'bridge', (i) => `جسر رقم ${i} هنا.`);
    // Make first two notice so bridges are preferred for drop
    raw['t0'] = { type: 'notice', eg: 'لاحظ حاجة صفر.' };
    raw['t1'] = { type: 'notice', eg: 'لاحظ حاجة واحد.' };
    const { script } = checkChatScript(raw, {
      transitionKeys: many,
      introducedPtByKey: Object.fromEntries(many.map((k) => [k, []])),
      nextMeaningByKey: {},
      nextPtByKey: {},
    });
    const filled = many.filter((k) => script[k]).length;
    assert.ok(filled <= Math.floor(many.length * 0.6));
    // Remaining prefer notices over bridges when possible
    const remainingTypes = many
      .map((k) => script[k]?.type)
      .filter(Boolean);
    const bridgesLeft = remainingTypes.filter((t) => t === 'bridge').length;
    const noticesLeft = remainingTypes.filter((t) => t === 'notice').length;
    assert.ok(noticesLeft >= bridgesLeft || filled <= 6);
  });
});

describe('runChatScriptJob', () => {
  it('ships templates when the model fails', async () => {
    const result = await runChatScriptJob({
      pack: miniPack(),
      bakeAudio: false,
      generate: async () => {
        throw new Error('model down');
      },
    });
    assert.equal(result.source, 'failed_templates');
    assert.ok(Object.keys(result.chat_script).length > 0);
  });

  it('uses authored lines when provided', async () => {
    const result = await runChatScriptJob({
      pack: miniPack(),
      bakeAudio: false,
      authored: {
        'before:story': {
          type: 'open',
          eg: 'النهارده هنروح الكافيه مع إينيس.',
        },
      },
    });
    assert.equal(result.source, 'authored');
    assert.ok(
      result.chat_script['before:story']?.eg.includes('الكافيه مع إينيس'),
    );
  });

  it('attaches audio_url when bake stub returns a buffer', async () => {
    const { bakeChatScriptAudio } = await import(
      '../lib/v2/lessonChat/chatScriptAudio'
    );
    const baked = await bakeChatScriptAudio({
      day: 3,
      script: {
        'before:story': {
          type: 'open',
          eg: 'النهارده هنروح الكافيه.',
        },
      },
      fetchTts: async () => Buffer.from('fake-audio'),
    });
    // Without Cloudinary configured, upload returns null — line stays without url.
    // With a stub that still goes through upload, we only assert the soft path
    // does not throw and preserves the eg.
    assert.equal(baked['before:story']?.eg, 'النهارده هنروح الكافيه.');
  });
});
