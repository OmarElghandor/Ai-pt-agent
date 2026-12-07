import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, beforeEach, afterEach } from 'node:test';
import { defaultGeneratePack } from '@/lib/v2/convoReview/buildPack';
import { criticConvoPack } from '@/lib/v2/convoReview/criticPack';
import {
  assertConvoPackLiveAllowed,
  ConvoPackLiveRequiredError,
  resolveConvoCriticModel,
  resolveConvoPackModel,
  resolveConvoRepairModel,
} from '@/lib/v2/convoReview/packModel';
import { validateConvoReviewPack } from '@/lib/v2/convoReview/validatePack';
import type { ConvoPack } from '@/lib/v2/convoReview/types';

describe('convo-review live gate + fixtures', () => {
  const prevLive = process.env.V2_CONVO_LIVE;

  beforeEach(() => {
    delete process.env.V2_CONVO_LIVE;
  });

  afterEach(() => {
    if (prevLive == null) delete process.env.V2_CONVO_LIVE;
    else process.env.V2_CONVO_LIVE = prevLive;
  });

  it('assertConvoPackLiveAllowed throws without V2_CONVO_LIVE', () => {
    assert.throws(
      () => assertConvoPackLiveAllowed('test'),
      (err: unknown) => err instanceof ConvoPackLiveRequiredError,
    );
  });

  it('defaultGeneratePack throws without live', async () => {
    await assert.rejects(
      () =>
        defaultGeneratePack({
          windowDays: [4, 3, 2],
          system: 'x',
          user: '{}',
        }),
      (err: unknown) => err instanceof ConvoPackLiveRequiredError,
    );
  });

  it('criticConvoPack throws without live', async () => {
    const pack = JSON.parse(
      readFileSync(
        path.join(
          process.cwd(),
          'tests/fixtures/convo-review/pack-6-5-4-ready.json',
        ),
        'utf8',
      ),
    ) as ConvoPack;
    await assert.rejects(
      () => criticConvoPack(pack),
      (err: unknown) => err instanceof ConvoPackLiveRequiredError,
    );
  });

  it('frozen ready fixtures validate', () => {
    for (const key of ['4-3-2', '5-4-3', '6-5-4']) {
      const pack = JSON.parse(
        readFileSync(
          path.join(
            process.cwd(),
            `tests/fixtures/convo-review/pack-${key}-ready.json`,
          ),
          'utf8',
        ),
      ) as ConvoPack;
      const v = validateConvoReviewPack(pack);
      assert.equal(v.ok, true, `${key}: ${v.fatals.map((f) => f.code).join(',')}`);
      assert.equal(pack.status, 'ready');
    }
  });

  it('defaults: Sonnet pack, Qwen critic/repair', () => {
    delete process.env.V2_CONVO_PACK_MODEL;
    delete process.env.V2_CONVO_CRITIC_MODEL;
    delete process.env.V2_CONVO_REPAIR_MODEL;
    assert.deepEqual(resolveConvoPackModel(), {
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
    });
    assert.equal(resolveConvoCriticModel().model, 'Qwen/Qwen3.8-Max');
    assert.equal(resolveConvoRepairModel().model, 'Qwen/Qwen3.8-Max');
  });

  it('openai-compatible anthropic pack model is forced to anthropic direct', () => {
    process.env.V2_CONVO_PACK_MODEL =
      'openai-compatible:anthropic/claude-sonnet-5-5';
    assert.deepEqual(resolveConvoPackModel(), {
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
    });
    delete process.env.V2_CONVO_PACK_MODEL;
  });
});
