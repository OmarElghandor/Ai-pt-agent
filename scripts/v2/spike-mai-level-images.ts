/**
 * G0 spike: 20 MAI-Image-2.7-Flash images through Vercel AI Gateway.
 * 10 objects (with object style anchor) + 10 scenes/actions (with themes).
 *
 * Usage:
 *   npx tsx scripts/v2/spike-mai-level-images.ts
 *   npx tsx scripts/v2/spike-mai-level-images.ts --limit=2
 *   npx tsx scripts/v2/spike-mai-level-images.ts --skip-qa
 *
 * Requires: AI_GATEWAY_API_KEY, MONGODB_URI, CLOUDINARY_URL (or local upload),
 * and ANTHROPIC_API_KEY unless --skip-qa.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '../../lib/mongo';
import {
  buildAuthoredImagePrompt,
  type ImageSpec,
} from '../../lib/v2/generation/images/templates';
import { visionQa } from '../../lib/v2/generation/images/visionQa';
import {
  generateMaiImage,
  isReferenceRejectedError,
  levelImageModel,
  type MaiImageSize,
} from '../../lib/v2/images/maiGateway';
import { uploadImage } from '../../lib/v2/images/storage';
import { loadImageThemes } from '../../lib/v2/images/themes';
import { V2ImageModel } from '../../lib/v2/mongo/models';

const OUT_DIR = path.join(process.cwd(), 'data', 'v2-images');
const RESULTS_PATH = path.join(OUT_DIR, 'mai-spike-results.json');
const OBJECT_ANCHOR = path.join(
  process.cwd(),
  'content/v2/assets/style-anchor-object.png',
);

function loadEnvFile(name: string) {
  const filePath = path.resolve(process.cwd(), name);
  if (!existsSync(filePath)) return;
  for (const raw of readFileSync(filePath, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

function argFlag(argv: string[], name: string): boolean {
  return argv.includes(`--${name}`);
}

function argValue(argv: string[], name: string): string | null {
  const flag = `--${name}=`;
  for (const a of argv) {
    if (a.startsWith(flag)) return a.slice(flag.length);
  }
  const idx = argv.indexOf(`--${name}`);
  if (idx >= 0 && argv[idx + 1] && !argv[idx + 1]!.startsWith('--')) {
    return argv[idx + 1]!;
  }
  return null;
}

type SpikeKind = 'object' | 'scene' | 'action';

type SpikeCase = {
  key: string;
  kind: SpikeKind;
  /** English subject / scene line from vocab meanings (no PT/AR invented). */
  subject: string;
  intent: string;
  theme?: string;
};

/** Concrete nouns — English meanings from A1 vocab (object fallback: meaning as subject). */
const OBJECT_CASES: Omit<SpikeCase, 'key' | 'kind'>[] = [
  { subject: 'one simple wooden bed with a plain duvet', intent: 'bed' },
  { subject: 'one metal house key on a small keyring', intent: 'key' },
  {
    subject: 'one white ceramic coffee cup with a little steam',
    intent: 'coffee',
  },
  {
    subject: 'one whole orange with a small green leaf on the stem',
    intent: 'orange',
  },
  { subject: 'one closed paperback book', intent: 'book' },
  { subject: 'one brown leather shoe', intent: 'shoe' },
  { subject: 'one modern smartphone face-up', intent: 'phone' },
  { subject: 'one simple wooden chair', intent: 'chair' },
  { subject: 'one clear drinking glass', intent: 'glass' },
  { subject: 'one round loaf of bread', intent: 'bread' },
];

/** Scene/action lines — English scene text already in A1 vocab example.image.scene. */
const SCENE_CASES: Omit<SpikeCase, 'key' | 'kind'>[] = [
  {
    subject:
      'two neighbours greeting each other on a building stairwell landing',
    intent: 'hello / greeting',
  },
  {
    subject: 'a man ordering at a café counter in soft morning light',
    intent: 'good morning',
  },
  {
    subject: 'a technician closing a washing machine and giving a thumbs-up',
    intent: 'done / ready',
  },
  {
    subject:
      'a confused man at a counter, the clerk explaining with hand gestures',
    intent: "I didn't understand",
  },
  {
    subject: 'a learner raising a hand to slow down a fast-talking friend',
    intent: 'more slowly',
  },
  {
    subject: 'a man holding up a whisk in a kitchen shop, asking the seller',
    intent: 'how do you say…?',
  },
  {
    subject: 'a man shrugging while a tourist shows him a map',
    intent: "I don't know",
  },
  {
    subject: 'two women shaking hands at a front door with a potted plant',
    intent: 'nice to meet you',
  },
  {
    subject:
      'colleagues waving goodbye at an office door on a Friday afternoon',
    intent: 'have a good weekend',
  },
  {
    subject: 'a woman asking a young couple at a bus stop where they live',
    intent: 'to live (reside)',
  },
];

type SpikeRow = {
  key: string;
  kind: SpikeKind;
  size_tried: string;
  size_accepted: string | null;
  ref_attempted: boolean;
  ref_accepted: boolean | null;
  latency_ms: number | null;
  cost_usd: number | null;
  cost_source: string | null;
  qa_ok: boolean | null;
  qa_reason: string | null;
  qa_cost_usd: number | null;
  url: string | null;
  model: string;
  error: string | null;
  prompt: string;
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildCases(): SpikeCase[] {
  const themes = loadImageThemes();
  const objects: SpikeCase[] = OBJECT_CASES.map((c, i) => ({
    key: `spike.mai.object.${pad2(i + 1)}`,
    kind: 'object' as const,
    subject: c.subject,
    intent: c.intent,
  }));
  const scenes: SpikeCase[] = SCENE_CASES.map((c, i) => ({
    key: `spike.mai.scene.${pad2(i + 1)}`,
    kind: (i % 2 === 0 ? 'scene' : 'action') as SpikeKind,
    subject: c.subject,
    intent: c.intent,
    theme: themes[i % themes.length]?.id,
  }));
  return [...objects, ...scenes];
}

function buildSpec(c: SpikeCase): ImageSpec {
  if (c.kind === 'object') {
    return {
      type: 'object',
      subject: c.subject,
      intent: c.intent,
    };
  }
  return {
    type: c.kind === 'action' ? 'action' : 'scene',
    subject: c.subject,
    intent: c.intent,
    theme: c.theme,
    // Anonymous adults only — empty characters → no cast sheets in prompt.
    characters: [],
  };
}

function buildPrompt(c: SpikeCase): string {
  const kind = c.kind === 'object' ? 'object' : c.kind;
  return buildAuthoredImagePrompt({
    characters: [],
    prompt: c.subject,
    kind,
    theme: c.theme,
  });
}

async function trySizes(): Promise<{
  accepted: MaiImageSize[];
  notes: string[];
}> {
  const candidates: MaiImageSize[] = ['1024x1024', '2048x2048'];
  const accepted: MaiImageSize[] = [];
  const notes: string[] = [];
  for (const size of candidates) {
    try {
      const r = await generateMaiImage({
        prompt:
          'A single red apple on white paper, ink and soft watercolour, no text.',
        size,
        maxRetries: 0,
      });
      accepted.push(size);
      notes.push(`${size}: ok (${r.latency_ms}ms, $${r.cost_usd})`);
    } catch (err) {
      notes.push(
        `${size}: FAIL ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return { accepted, notes };
}

async function persistImage(opts: {
  key: string;
  buffer: Buffer;
  prompt: string;
  spec: ImageSpec;
  kind: SpikeKind;
  model: string;
  cost_usd: number;
  qa: unknown;
  size: string;
  ref_accepted: boolean | null;
}): Promise<{ url: string; public_id: string }> {
  const uploaded = await uploadImage({
    key: opts.key,
    buffer: opts.buffer,
  });
  await connectMongo();
  const Model = V2ImageModel();
  const prev = await Model.findOne({ key: opts.key }).lean();
  await Model.findOneAndUpdate(
    { key: opts.key },
    {
      $set: {
        status: 'ready',
        url: uploaded.url,
        public_id: uploaded.public_id,
        cloudinary_version: uploaded.version,
        kind: 'content',
        type: opts.kind,
        prompt: opts.prompt,
        prompt_source: 'authored',
        spec: {
          ...opts.spec,
          spike: {
            model: opts.model,
            size: opts.size,
            ref_accepted: opts.ref_accepted,
          },
        },
        qa: opts.qa,
        cost_usd: (prev?.cost_usd ?? 0) + opts.cost_usd,
        version: (prev?.version ?? 0) + 1,
        reason: null,
        used_by: ['spike:mai-g0'],
      },
      $unset: { generating_started_at: 1 },
      $push: {
        attempts: {
          at: new Date(),
          model: opts.model,
          size: opts.size,
          cost_usd: opts.cost_usd,
          qa_cost_usd:
            opts.qa && typeof opts.qa === 'object' && 'cost_usd' in opts.qa
              ? Number((opts.qa as { cost_usd?: number }).cost_usd ?? 0)
              : 0,
          qa_ok:
            opts.qa && typeof opts.qa === 'object' && 'ok' in opts.qa
              ? Boolean((opts.qa as { ok?: boolean }).ok)
              : undefined,
          reason: 'spike-mai-g0',
        },
      },
    },
    { upsert: true },
  );
  return { url: uploaded.url, public_id: uploaded.public_id };
}

async function runOne(
  c: SpikeCase,
  opts: { skipQa: boolean; defaultSize: MaiImageSize },
): Promise<SpikeRow> {
  const prompt = buildPrompt(c);
  const spec = buildSpec(c);
  const model = levelImageModel();
  const row: SpikeRow = {
    key: c.key,
    kind: c.kind,
    size_tried: opts.defaultSize,
    size_accepted: null,
    ref_attempted: c.kind === 'object',
    ref_accepted: null,
    latency_ms: null,
    cost_usd: null,
    cost_source: null,
    qa_ok: null,
    qa_reason: null,
    qa_cost_usd: null,
    url: null,
    model,
    error: null,
    prompt,
  };

  let refs: Buffer[] | undefined;
  if (c.kind === 'object') {
    if (!existsSync(OBJECT_ANCHOR)) {
      row.error = `object anchor missing: ${OBJECT_ANCHOR}`;
      return row;
    }
    refs = [readFileSync(OBJECT_ANCHOR)];
  }

  let generated;
  try {
    generated = await generateMaiImage({
      prompt,
      references: refs,
      size: opts.defaultSize,
      maxRetries: 0,
    });
    if (c.kind === 'object') row.ref_accepted = true;
  } catch (err) {
    if (c.kind === 'object' && refs && isReferenceRejectedError(err)) {
      row.ref_accepted = false;
      console.warn(
        `  ref rejected for ${c.key}; retrying text-only once`,
        err instanceof Error ? err.message : err,
      );
      try {
        generated = await generateMaiImage({
          prompt,
          size: opts.defaultSize,
          maxRetries: 0,
        });
      } catch (err2) {
        row.error = err2 instanceof Error ? err2.message : String(err2);
        return row;
      }
    } else {
      // Try alternate size once for measurement (not a production retry policy).
      const alt: MaiImageSize =
        opts.defaultSize === '1024x1024' ? '2048x2048' : '1024x1024';
      row.size_tried = `${opts.defaultSize} then ${alt}`;
      try {
        generated = await generateMaiImage({
          prompt,
          references: refs,
          size: alt,
          maxRetries: 0,
        });
        if (c.kind === 'object') row.ref_accepted = true;
      } catch (err2) {
        if (c.kind === 'object' && refs && isReferenceRejectedError(err2)) {
          row.ref_accepted = false;
          try {
            generated = await generateMaiImage({
              prompt,
              size: alt,
              maxRetries: 0,
            });
          } catch (err3) {
            row.error = err3 instanceof Error ? err3.message : String(err3);
            return row;
          }
        } else {
          row.error = err2 instanceof Error ? err2.message : String(err2);
          return row;
        }
      }
    }
  }

  row.latency_ms = generated.latency_ms;
  row.cost_usd = generated.cost_usd;
  row.cost_source = generated.cost_source;
  row.size_accepted = generated.size;
  row.model = generated.model;

  let qa: Awaited<ReturnType<typeof visionQa>> | null = null;
  let qaCost = 0;
  if (!opts.skipQa) {
    try {
      qa = await visionQa(generated.buffer, spec);
      qaCost = qa.cost_usd;
      row.qa_ok = qa.ok;
      row.qa_cost_usd = qaCost;
      if (!qa.ok) {
        const failed = Object.entries(qa.answers)
          .filter(([, v]) => v === false)
          .map(([k]) => k);
        row.qa_reason = failed.join(',') || 'qa_failed';
      } else {
        row.qa_reason = null;
      }
    } catch (err) {
      row.qa_ok = null;
      row.qa_reason = err instanceof Error ? err.message : String(err);
    }
  }

  try {
    const saved = await persistImage({
      key: c.key,
      buffer: generated.buffer,
      prompt,
      spec,
      kind: c.kind,
      model: generated.model,
      cost_usd: generated.cost_usd + qaCost,
      qa: qa
        ? { ok: qa.ok, answers: qa.answers, cost_usd: qa.cost_usd }
        : { skipped: true },
      size: generated.size ?? opts.defaultSize,
      ref_accepted: row.ref_accepted,
    });
    row.url = saved.url;
  } catch (err) {
    row.error = `upload/persist: ${err instanceof Error ? err.message : String(err)}`;
  }

  return row;
}

function printTable(rows: SpikeRow[]) {
  const header =
    '| key | kind | size | ref | ms | cost | qa | url |\n|---|---|---|---|---|---|---|---|';
  const lines = rows.map((r) => {
    const ref =
      r.ref_accepted === null ? '—' : r.ref_accepted ? 'yes' : 'no';
    const cost =
      r.cost_usd == null ? '—' : `$${r.cost_usd.toFixed(4)}`;
    const qa =
      r.qa_ok == null ? (r.qa_reason ? `err` : '—') : r.qa_ok ? 'ok' : 'fail';
    const url = r.url ? 'yes' : r.error ? 'ERR' : '—';
    return `| ${r.key} | ${r.kind} | ${r.size_accepted ?? r.size_tried} | ${ref} | ${r.latency_ms ?? '—'} | ${cost} | ${qa} | ${url} |`;
  });
  console.log('\n' + [header, ...lines].join('\n'));
}

async function main() {
  const argv = process.argv.slice(2);
  const skipQa = argFlag(argv, 'skip-qa');
  const skipSizeProbe = argFlag(argv, 'skip-size-probe');
  const limitRaw = argValue(argv, 'limit');
  const limit = limitRaw ? Number(limitRaw) : null;

  if (!process.env.AI_GATEWAY_API_KEY?.trim()) {
    console.error(
      'FAIL: AI_GATEWAY_API_KEY is not set. Add it to .env.local and re-run.',
    );
    process.exit(1);
  }
  if (!mongoConfigured()) {
    console.error('FAIL: MONGODB_URI is not set.');
    process.exit(1);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  await connectMongo();

  console.log('model:', levelImageModel());
  console.log('object anchor:', OBJECT_ANCHOR, existsSync(OBJECT_ANCHOR));

  let defaultSize: MaiImageSize = '1024x1024';
  let sizeProbe: { accepted: MaiImageSize[]; notes: string[] } = {
    accepted: [],
    notes: [],
  };
  if (!skipSizeProbe) {
    console.log('— size probe');
    sizeProbe = await trySizes();
    for (const n of sizeProbe.notes) console.log(' ', n);
    if (sizeProbe.accepted.includes('1024x1024')) {
      defaultSize = '1024x1024';
    } else if (sizeProbe.accepted[0]) {
      defaultSize = sizeProbe.accepted[0]!;
    } else {
      console.error('FAIL: no accepted image sizes from MAI');
      process.exit(1);
    }
  }

  let cases = buildCases();
  if (limit != null && Number.isFinite(limit) && limit > 0) {
    cases = cases.slice(0, limit);
  }

  const rows: SpikeRow[] = [];
  for (const c of cases) {
    console.log(`— ${c.key} (${c.kind})`);
    const row = await runOne(c, { skipQa, defaultSize });
    rows.push(row);
    if (row.error) console.error('  ERROR', row.error);
    else
      console.log(
        `  ok ${row.latency_ms}ms $${row.cost_usd} qa=${row.qa_ok} ref=${row.ref_accepted}`,
      );
  }

  const withCost = rows.filter((r) => r.cost_usd != null && !r.error);
  const avg =
    withCost.length > 0
      ? withCost.reduce((s, r) => s + (r.cost_usd ?? 0), 0) / withCost.length
      : null;

  const summary = {
    at: new Date().toISOString(),
    model: levelImageModel(),
    default_size: defaultSize,
    size_probe: sizeProbe,
    n: rows.length,
    n_ok: rows.filter((r) => r.url && !r.error).length,
    n_failed: rows.filter((r) => r.error).length,
    average_cost_usd: avg,
    suggested_LEVEL_IMAGE_EXPECTED_COST: avg != null ? Number(avg.toFixed(4)) : null,
    rows,
  };

  writeFileSync(RESULTS_PATH, JSON.stringify(summary, null, 2));
  printTable(rows);
  console.log('\nWrote', RESULTS_PATH);
  if (avg != null) {
    console.log(
      `Average cost (image API only, excl. separate accounting): $${avg.toFixed(4)}`,
    );
    console.log(
      `Set LEVEL_IMAGE_EXPECTED_COST=${avg.toFixed(4)} after reviewing pictures.`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
