/**
 * OpenAI image Batch helpers — retired.
 * All v2 images use MAI via Vercel AI Gateway; Batch is not supported.
 */

import type { ImageQuality } from './pricing';

/** OpenAI Batch is not used — images are MAI-only via the AI Gateway. */
export function imageBatchSupported(): boolean {
  return false;
}

export function imageBatchEnabled(): boolean {
  return false;
}

export type BatchImageLine = {
  custom_id: string;
  endpoint: '/v1/images/edits' | '/v1/images/generations';
  body: Record<string, unknown>;
};

function unsupported(): never {
  throw new Error(
    'OpenAI image Batch is disabled — images use MAI via AI Gateway only',
  );
}

/** @deprecated MAI-only; always throws. */
export async function uploadOpenAiImageFile(
  _buffer: Buffer,
  _filename: string,
): Promise<string> {
  unsupported();
}

export function buildEditsBatchLine(_opts: {
  custom_id: string;
  prompt: string;
  file_ids: string[];
  size: string;
  quality?: ImageQuality;
  model?: string;
}): BatchImageLine {
  unsupported();
}

/** @deprecated MAI-only; always throws. */
export async function createImageBatch(_opts: {
  lines: BatchImageLine[];
  endpoint?: '/v1/images/edits' | '/v1/images/generations';
}): Promise<{ batch_id: string }> {
  unsupported();
}

/** @deprecated MAI-only; always throws. */
export async function retrieveBatch(_batchId: string): Promise<unknown> {
  unsupported();
}
