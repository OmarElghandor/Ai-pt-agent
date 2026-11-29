import type { ImageQuality } from './pricing';
import type { ImageSpec } from '@/lib/v2/generation/images/templates';

/**
 * Default quality by image kind. Override via IMAGE_QUALITY_TIERS JSON env:
 * {"object":"low","action":"low","emotion":"low","place":"medium","scene":"medium","story_panel":"medium"}
 */
const DEFAULT_TIERS: Record<ImageSpec['type'], ImageQuality> = {
  object: 'low',
  action: 'low',
  emotion: 'low',
  place: 'medium',
  scene: 'medium',
  story_panel: 'medium',
};

function parseEnvTiers(): Partial<Record<ImageSpec['type'], ImageQuality>> {
  const raw = process.env.IMAGE_QUALITY_TIERS?.trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    const out: Partial<Record<ImageSpec['type'], ImageQuality>> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const q = String(v).toLowerCase();
      if (q !== 'low' && q !== 'medium' && q !== 'high') continue;
      if (k in DEFAULT_TIERS) {
        out[k as ImageSpec['type']] = q;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function qualityForImageType(
  type: ImageSpec['type'] | string | null | undefined,
): ImageQuality {
  const overrides = parseEnvTiers();
  const key = (type ?? 'object') as ImageSpec['type'];
  return overrides[key] ?? DEFAULT_TIERS[key] ?? 'medium';
}

/** Word-like kinds that get the cheaper QA retry policy. */
export function isWordImageType(
  type: ImageSpec['type'] | string | null | undefined,
): boolean {
  return type === 'object' || type === 'action' || type === 'emotion';
}
