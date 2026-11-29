import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Item } from '../lib/v2/content/items';
import {
  cardFaceFromItem,
  itemImageUrl,
} from '../lib/v2/decks/curriculum';

describe('cardFaceFromItem · lesson images', () => {
  it('copies item.image.url onto word and phrase faces', () => {
    const word = {
      type: 'word',
      id: 'food.cheese',
      tl: 'o queijo',
      ar: 'الجبن',
      gender: 'm',
      has_card: true,
      image: {
        key: 'food.cheese',
        url: 'https://res.cloudinary.com/demo/image/upload/food.cheese.png',
      },
    } as Item;

    const phrase = {
      type: 'phrase',
      id: 'phrase.queria',
      tl: 'Queria um café',
      ar: 'عايز قهوة',
      context_eg: 'في المقهى',
      cloze: 'Queria',
      role: 'said',
      has_card: true,
      image: {
        key: 'phrase.queria',
        url: 'https://res.cloudinary.com/demo/image/upload/phrase.queria.png',
      },
    } as Item;

    const wordFace = cardFaceFromItem(word);
    const phraseFace = cardFaceFromItem(phrase);

    assert.equal(wordFace?.kind, 'word');
    assert.equal(
      wordFace?.image_url,
      'https://res.cloudinary.com/demo/image/upload/food.cheese.png',
    );
    assert.equal(phraseFace?.kind, 'phrase');
    assert.equal(
      phraseFace?.image_url,
      'https://res.cloudinary.com/demo/image/upload/phrase.queria.png',
    );
  });

  it('falls back to absolute media.image when denormalized link is missing', () => {
    const item = {
      type: 'word',
      id: 'food.bread',
      tl: 'o pão',
      ar: 'الخبز',
      gender: 'm',
      has_card: true,
      media: { image: 'https://cdn.example.com/bread.png' },
    } as Item;

    assert.equal(itemImageUrl(item), 'https://cdn.example.com/bread.png');
    assert.equal(
      cardFaceFromItem(item)?.image_url,
      'https://cdn.example.com/bread.png',
    );
  });

  it('omits image_url when the item has no ready image', () => {
    const item = {
      type: 'word',
      id: 'food.milk',
      tl: 'o leite',
      ar: 'الحليب',
      gender: 'm',
      has_card: true,
    } as Item;

    assert.equal(itemImageUrl(item), undefined);
    assert.equal(cardFaceFromItem(item)?.image_url, undefined);
  });
});
