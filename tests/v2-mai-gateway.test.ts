import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  costFromMaiResult,
  isReferenceRejectedError,
} from '../lib/v2/images/maiGateway';
import {
  MAI_DEFAULT_MODEL,
  estimateImageCostUsd,
  imageModelId,
  isMaiImageModel,
} from '../lib/v2/images/pricing';
import { customDeckImageModelId } from '../lib/v2/decks/images';
import { imageBatchSupported } from '../lib/v2/images/batchClient';

describe('MAI is the only image model', () => {
  it('ignores gpt env overrides and always uses MAI', () => {
    const prev = {
      IMAGE_MODEL: process.env.IMAGE_MODEL,
      LEVEL_IMAGE_MODEL: process.env.LEVEL_IMAGE_MODEL,
      OPENAI_IMAGE_MODEL: process.env.OPENAI_IMAGE_MODEL,
      CUSTOM_DECK_IMAGE_MODEL: process.env.CUSTOM_DECK_IMAGE_MODEL,
    };
    try {
      process.env.IMAGE_MODEL = 'gpt-image-2.5-flare-2026-09-08';
      process.env.OPENAI_IMAGE_MODEL = 'gpt-image-1';
      process.env.CUSTOM_DECK_IMAGE_MODEL = 'gpt-image-1';
      assert.equal(imageModelId(), MAI_DEFAULT_MODEL);
      assert.equal(customDeckImageModelId(), MAI_DEFAULT_MODEL);
      assert.equal(isMaiImageModel(imageModelId()), true);
      assert.equal(imageBatchSupported(), false);
      assert.equal(
        estimateImageCostUsd({
          size: '1024x1024',
          quality: 'medium',
        }),
        0.011,
      );
    } finally {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

describe('maiGateway costFromMaiResult', () => {
  it('prefers gateway.cost over token math', () => {
    const r = costFromMaiResult({
      providerMetadata: { gateway: { cost: '0.0123' } },
      usage: { inputTokens: 1000, outputTokens: 1000 },
    });
    assert.equal(r.cost_source, 'gateway');
    assert.equal(r.cost_usd, 0.0123);
  });

  it('falls back to published token rates', () => {
    const r = costFromMaiResult({
      providerMetadata: {},
      usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
    });
    assert.equal(r.cost_source, 'tokens');
    assert.equal(r.cost_usd, 1.75 + 10);
  });

  it('returns unknown when nothing to price', () => {
    const r = costFromMaiResult({
      providerMetadata: null,
      usage: {},
    });
    assert.equal(r.cost_source, 'unknown');
    assert.equal(r.cost_usd, 0);
  });
});

describe('isReferenceRejectedError', () => {
  it('detects reference rejection wording', () => {
    assert.equal(
      isReferenceRejectedError(new Error('Invalid reference image')),
      true,
    );
    assert.equal(isReferenceRejectedError(new Error('timeout')), false);
  });
});
