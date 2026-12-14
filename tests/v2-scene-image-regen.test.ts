import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { buildLevelsImageSpec } from '../lib/v2/decks/levelsImages';
import {
  SCENE_REGEN_SCOPE,
  regenerateOneSceneImage,
} from '../lib/v2/decks/levelsSceneEnqueue';
import { sceneImageKey } from '../lib/v2/decks/sentenceCard';

describe('admin scene image regenerate_one', () => {
  it('builds levels spec from the visible main sentence', () => {
    const mainTl = 'Eu marco aqui com o lápis.';
    const spec = buildLevelsImageSpec({
      style: 'loose watercolour',
      palette: 'teal',
      scene: mainTl,
      person: 'eu',
      meaning_en: 'to mark',
    });
    assert.equal(spec.type, 'scene');
    assert.equal(spec.intent, mainTl);
    assert.match(spec.subject, /anonymous adult/i);
    assert.match(spec.subject, /Eu marco aqui/);
    assert.equal(spec.qa_context, 'to mark');
  });

  it('rejects non-scene keys and empty scene without Mongo', async () => {
    const badKey = await regenerateOneSceneImage({
      key: 'sentence.to_mark.1',
      scene: 'Eu marco aqui.',
    });
    assert.equal(badKey.ok, false);
    assert.match(badKey.error ?? '', /scene\.\*/);

    const empty = await regenerateOneSceneImage({
      key: sceneImageKey('to_mark'),
      scene: '   ',
    });
    assert.equal(empty.ok, false);
    assert.match(empty.error ?? '', /scene required/);
  });

  it('admin levels route wires regenerate_one + view=one', () => {
    const route = readFileSync(
      path.join(
        process.cwd(),
        'app/api/v2/admin/levels/images/route.ts',
      ),
      'utf8',
    );
    assert.match(route, /regenerate_one/);
    assert.match(route, /regenerateOneSceneImage/);
    assert.match(route, /view === 'one'/);
    assert.match(route, /SCENE_REGEN_SCOPE/);
    assert.match(route, /drainLevelsScopeUntilIdle/);
  });

  it('BackFace shows SceneImageRegenerate only for admin scene keys', () => {
    const faces = readFileSync(
      path.join(process.cwd(), 'components/v2/cards/CardFaces.tsx'),
      'utf8',
    );
    assert.match(faces, /SceneImageRegenerate/);
    assert.match(faces, /isAdmin/);
    assert.match(faces, /scene\./);

    const review = readFileSync(
      path.join(process.cwd(), 'app/(v2)/(flow)/cards/review/page.tsx'),
      'utf8',
    );
    assert.match(review, /getCurrentV2User/);
    assert.match(review, /isAdmin=\{isAdmin\}/);

    const overlay = readFileSync(
      path.join(
        process.cwd(),
        'components/v2/cards/SceneImageRegenerate.tsx',
      ),
      'utf8',
    );
    assert.match(overlay, /action: 'regenerate_one'/);
    assert.match(overlay, /view=one/);
    assert.equal(SCENE_REGEN_SCOPE, 'regen');
  });
});
