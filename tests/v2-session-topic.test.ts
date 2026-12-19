import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { reportTopicImages } from '../lib/v2/session/images';
import {
  loadSessionPrices,
  sessionCostUsd,
} from '../lib/v2/session/prices';
import {
  loadTopicMap,
  validateTopicMap,
  type TopicMap,
} from '../lib/v2/session/topicMap';

function seasonsRaw(): TopicMap {
  const file = path.join(
    process.cwd(),
    'content/v2/session/topics/seasons.json',
  );
  return JSON.parse(readFileSync(file, 'utf8')) as TopicMap;
}

describe('nour session topic map', () => {
  it('loads and validates seasons.json', () => {
    const map = loadTopicMap('seasons', { fresh: true });
    assert.equal(map.slug, 'seasons');
    assert.equal(map.layers.length, 5);
    assert.equal(map.layers[0]?.words.length, 7);
    assert.ok(map.openings.male.tl.length >= 2);
    assert.ok(map.openings.female.eg.length > 0);
    assert.ok(map.close.male.includes('{name}'));
    assert.equal(map.close.next_topic, 'roupa de inverno');
  });

  it('fails a recall word that points to a later layer', () => {
    const raw = seasonsRaw();
    raw.layers[0]!.recall = ['a praia'];
    const result = validateTopicMap(raw);
    assert.equal(result.ok, false);
    assert.ok(
      result.issues.some((issue) => issue.message.includes('earlier layer')),
    );
  });

  it('fails a missing concept_en', () => {
    const raw = seasonsRaw();
    raw.layers[0]!.words[0]!.concept_en = '';
    const result = validateTopicMap(raw);
    assert.equal(result.ok, false);
    assert.ok(
      result.issues.some((issue) => issue.path.includes('concept_en')),
    );
  });

  it('fails a você in a question', () => {
    const raw = seasonsRaw();
    raw.layers[0]!.questions[0] = 'Você gosta do inverno?';
    const result = validateTopicMap(raw);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((issue) => /você/i.test(issue.message)));
  });

  it('reports image hits without generating', async () => {
    const map = loadTopicMap('seasons', { fresh: true });
    const report = await reportTopicImages(map, async (keys) => {
      const found = new Map<string, { key: string; url: string }>();
      if (keys.includes('word.rain')) {
        found.set('word.rain', { key: 'word.rain', url: 'https://example.test/rain.png' });
      }
      return found;
    });
    assert.equal(report.total, 24);
    assert.equal(report.with_image, 1);
    assert.ok(report.missing.some((row) => row.concept_en === 'spring'));
  });

  it('prices a known model and leaves a missing model unknown', () => {
    const table = loadSessionPrices({ fresh: true });
    const known = sessionCostUsd(
      'Qwen/Qwen3-235B-A22B-Instruct-2507',
      { input_tokens: 1_000_000, output_tokens: 1_000_000 },
      table,
    );
    assert.equal(known, 0.09 + 0.55);
    assert.equal(
      sessionCostUsd('missing/model', { input_tokens: 10, output_tokens: 10 }, table),
      null,
    );
  });
});
