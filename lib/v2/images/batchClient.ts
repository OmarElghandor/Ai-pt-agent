/**
 * OpenAI Batch API helpers for image edits/generations.
 *
 * Spike (2026-11-28): Batch supports `/v1/images/edits` and `/v1/images/generations`
 * for gpt-image-2.5-flare (incl. 2026-09-08 snapshots) at ~½ token rates
 * (`IMAGE_TOKEN_RATES_BATCH` in pricing.ts). GPT-Image-2.6 does NOT support Batch.
 *
 * Enable lesson batch enqueue with IMAGE_USE_BATCH=1 (admin generate-missing
 * body.batch=true). Refs must be uploaded as OpenAI files first — Cloudinary
 * URLs alone are not accepted in JSONL multipart-less bodies.
 */

import { imageModelId, type ImageQuality } from './pricing';

function getApiKey(): string {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('OPENAI_API_KEY is not set');
  return key;
}

export function imageBatchSupported(): boolean {
  const model = imageModelId().toLowerCase();
  // 2.5 flare/sunburst (+ dated snapshots) support Batch; 2.6 does not.
  if (model.includes('2.6')) return false;
  return model.includes('image-2') || model.includes('gpt-image-1');
}

export function imageBatchEnabled(): boolean {
  return (
    process.env.IMAGE_USE_BATCH?.trim() === '1' && imageBatchSupported()
  );
}

export type BatchImageLine = {
  custom_id: string;
  endpoint: '/v1/images/edits' | '/v1/images/generations';
  body: Record<string, unknown>;
};

/** Upload a PNG buffer as an OpenAI file for batch image refs. */
export async function uploadOpenAiImageFile(
  buffer: Buffer,
  filename: string,
): Promise<string> {
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(buffer)], { type: 'image/png' }),
    filename.endsWith('.png') ? filename : `${filename}.png`,
  );
  form.append('purpose', 'user_data');
  const res = await fetch('https://api.openai.com/v1/files', {
    method: 'POST',
    headers: { Authorization: `Bearer ${getApiKey()}` },
    body: form,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenAI file upload failed (${res.status}): ${text.slice(0, 400)}`);
  }
  const json = (await res.json()) as { id?: string };
  if (!json.id) throw new Error('OpenAI file upload returned no id');
  return json.id;
}

export function buildEditsBatchLine(opts: {
  custom_id: string;
  prompt: string;
  size: string;
  quality: ImageQuality;
  image_file_ids: string[];
  model?: string;
}): BatchImageLine {
  return {
    custom_id: opts.custom_id,
    endpoint: '/v1/images/edits',
    body: {
      model: opts.model ?? imageModelId(),
      prompt: opts.prompt,
      size: opts.size,
      quality: opts.quality,
      n: 1,
      images: opts.image_file_ids.map((file_id) => ({ file_id })),
    },
  };
}

export async function createImageBatch(
  lines: BatchImageLine[],
): Promise<{ batch_id: string; input_file_id: string }> {
  if (!lines.length) throw new Error('empty batch');
  const endpoint = lines[0]!.endpoint;
  if (lines.some((l) => l.endpoint !== endpoint)) {
    throw new Error('batch lines must share one endpoint');
  }

  const jsonl = lines
    .map((l) =>
      JSON.stringify({
        custom_id: l.custom_id,
        method: 'POST',
        url: l.endpoint,
        body: l.body,
      }),
    )
    .join('\n');

  const form = new FormData();
  form.append(
    'file',
    new Blob([jsonl], { type: 'application/jsonl' }),
    'image-batch.jsonl',
  );
  form.append('purpose', 'batch');
  const up = await fetch('https://api.openai.com/v1/files', {
    method: 'POST',
    headers: { Authorization: `Bearer ${getApiKey()}` },
    body: form,
  });
  if (!up.ok) {
    const text = await up.text();
    throw new Error(`Batch input upload failed (${up.status}): ${text.slice(0, 400)}`);
  }
  const upJson = (await up.json()) as { id?: string };
  if (!upJson.id) throw new Error('Batch input upload returned no id');

  const res = await fetch('https://api.openai.com/v1/batches', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      input_file_id: upJson.id,
      endpoint,
      completion_window: '24h',
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Batch create failed (${res.status}): ${text.slice(0, 400)}`);
  }
  const batch = (await res.json()) as { id?: string };
  if (!batch.id) throw new Error('Batch create returned no id');
  return { batch_id: batch.id, input_file_id: upJson.id };
}

export async function retrieveBatch(batchId: string): Promise<{
  id: string;
  status: string;
  output_file_id?: string;
  error_file_id?: string;
  request_counts?: Record<string, number>;
}> {
  const res = await fetch(`https://api.openai.com/v1/batches/${batchId}`, {
    headers: { Authorization: `Bearer ${getApiKey()}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Batch retrieve failed (${res.status}): ${text.slice(0, 400)}`);
  }
  return (await res.json()) as {
    id: string;
    status: string;
    output_file_id?: string;
    error_file_id?: string;
    request_counts?: Record<string, number>;
  };
}

export async function downloadBatchOutputFile(
  fileId: string,
): Promise<string> {
  const res = await fetch(`https://api.openai.com/v1/files/${fileId}/content`, {
    headers: { Authorization: `Bearer ${getApiKey()}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Batch output download failed (${res.status}): ${text.slice(0, 400)}`);
  }
  return res.text();
}
