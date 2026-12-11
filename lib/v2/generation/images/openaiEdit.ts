/**
 * Image provider adapter — MAI-Image-2.7-Flash via Vercel AI Gateway only.
 * (Module name kept for call-site compatibility.)
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ImageSize } from './templates';
import {
  generateMaiImage,
  isReferenceRejectedError,
} from '@/lib/v2/images/maiGateway';
import {
  imageModelId,
  type ImageApiUsage,
  type ImageQuality,
} from '@/lib/v2/images/pricing';

const OUT_DIR = path.join(process.cwd(), 'data', 'v2-images');

export type ImageRefInput =
  | { path: string }
  | { buffer: Buffer; filename?: string }
  | { url: string };

export type ImageApiResult = {
  buffer: Buffer;
  usage: ImageApiUsage | null;
  model: string;
};

async function materializeRefBuffer(ref: ImageRefInput): Promise<Buffer> {
  if ('path' in ref) {
    if (!existsSync(ref.path)) {
      throw new Error(`Reference image missing: ${ref.path}`);
    }
    return readFileSync(ref.path);
  }
  if ('buffer' in ref) {
    return ref.buffer;
  }
  const res = await fetch(ref.url);
  if (!res.ok) {
    throw new Error(
      `Failed to fetch reference image (${res.status}): ${ref.url}`,
    );
  }
  return Buffer.from(await res.arrayBuffer());
}

async function viaMai(opts: {
  prompt: string;
  size: ImageSize;
  model: string;
  references?: ImageRefInput[];
}): Promise<ImageApiResult> {
  const refs = opts.references?.length
    ? await Promise.all(opts.references.map(materializeRefBuffer))
    : undefined;
  try {
    const result = await generateMaiImage({
      prompt: opts.prompt,
      size: opts.size,
      model: opts.model,
      references: refs,
      maxRetries: 0,
    });
    return {
      buffer: result.buffer,
      model: result.model,
      usage: {
        input_tokens: result.usage.input_tokens,
        output_tokens: result.usage.output_tokens,
        total_tokens: result.usage.total_tokens,
      },
    };
  } catch (err) {
    // If the gateway rejects reference images, fall back to text-only once.
    if (refs?.length && isReferenceRejectedError(err)) {
      const result = await generateMaiImage({
        prompt: opts.prompt,
        size: opts.size,
        model: opts.model,
        maxRetries: 0,
      });
      return {
        buffer: result.buffer,
        model: result.model,
        usage: {
          input_tokens: result.usage.input_tokens,
          output_tokens: result.usage.output_tokens,
          total_tokens: result.usage.total_tokens,
        },
      };
    }
    throw err;
  }
}

/** Image edits with reference image(s) — MAI only. */
export async function editImage(opts: {
  prompt: string;
  references: ImageRefInput[];
  size: ImageSize;
  quality?: ImageQuality;
  model?: string;
}): Promise<ImageApiResult> {
  if (!opts.references.length) {
    throw new Error('editImage requires at least one reference');
  }
  return viaMai({
    prompt: opts.prompt,
    size: opts.size,
    model: opts.model?.trim() || imageModelId(),
    references: opts.references,
  });
}

/** Text-only image generation — MAI only. */
export async function generateImage(opts: {
  prompt: string;
  size: ImageSize;
  quality?: ImageQuality;
  model?: string;
}): Promise<ImageApiResult> {
  return viaMai({
    prompt: opts.prompt,
    size: opts.size,
    model: opts.model?.trim() || imageModelId(),
  });
}

/** @deprecated Prefer Cloudinary/local storage adapter. Kept for legacy pack path. */
export function saveGeneratedImage(key: string, buffer: Buffer): string {
  mkdirSync(OUT_DIR, { recursive: true });
  const safe = key.replace(/[^a-z0-9._-]/gi, '_');
  const out = path.join(OUT_DIR, `${safe}.png`);
  writeFileSync(out, buffer);
  return out;
}

export function generatedImagePath(key: string): string {
  const safe = key.replace(/[^a-z0-9._-]/gi, '_');
  return path.join(OUT_DIR, `${safe}.png`);
}
