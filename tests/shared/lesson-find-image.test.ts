import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildFindImageRounds,
  findImageStepVisible,
  lessonItemImageAspect,
  lessonItemImageUrl,
} from '../../packages/shared/src/index.ts';
import { TRANSLATIONS } from '../../packages/shared/src/i18n/catalog.ts';

function phrase(id: string, tl: string) {
  return { id, type: 'phrase', tl, ar: `معنى ${tl}` };
}

describe('shared find-image rounds', () => {
  it('builds rounds from carded phrases', () => {
    const items = [
      phrase('phrase.a', 'Olá'),
      phrase('phrase.b', 'Bom dia'),
      phrase('phrase.c', 'Boa tarde'),
      phrase('phrase.d', 'Boa noite'),
    ];
    assert.equal(findImageStepVisible(items), true);
    const rounds = buildFindImageRounds(items, { random: () => 0.3 });
    assert.ok(rounds);
    assert.ok(rounds.length >= 1);
    assert.equal(rounds[0]!.cards.length, 4);
    assert.ok(rounds[0]!.cards[rounds[0]!.correctIndex]);
  });
});

describe('lesson item image helper', () => {
  it('reads image.url and phrase aspect', () => {
    assert.equal(
      lessonItemImageUrl({
        type: 'phrase',
        image: { url: 'https://cdn.example/p.jpg' },
      }),
      'https://cdn.example/p.jpg',
    );
    assert.equal(lessonItemImageAspect({ type: 'phrase' }), '4:3');
    assert.equal(lessonItemImageAspect({ type: 'word' }), '1:1');
    assert.equal(
      lessonItemImageUrl({ media: { image: 'https://cdn.example/m.jpg' } }),
      'https://cdn.example/m.jpg',
    );
    assert.equal(lessonItemImageUrl({ media: { image: 'v2/key' } }), null);
  });
});

describe('lesson i18n chat keys', () => {
  it('includes resume, find-image, and day-map copy', () => {
    for (const locale of ['ar-EG', 'en'] as const) {
      const lesson = TRANSLATIONS[locale].lesson;
      for (const key of [
        'resumeTitle',
        'findScore',
        'endCards',
        'dayStations',
        'anotherExample',
        'storyDone',
        'rule',
        'gotIt',
        'questionProgress',
        'startChat',
        'dayHeading',
      ] as const) {
        assert.ok(lesson[key], `${locale} missing lesson.${key}`);
      }
    }
  });
});
