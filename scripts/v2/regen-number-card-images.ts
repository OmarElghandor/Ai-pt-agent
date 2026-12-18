/**
 * Force-regenerate number-card images (num.*) for days 8, 9, 11.
 * Usage: npx tsx scripts/v2/regen-number-card-images.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectMongo, mongoConfigured } from '../../lib/mongo';
import {
  buildImageManifest,
  generateContentImage,
  loadLessonAndStoryForImages,
  resolveImageScene,
  specFromAuthoredScene,
} from '../../lib/v2/images';
import { numberCardDigit } from '../../lib/v2/images/numberCard';
import { V2ImageModel } from '../../lib/v2/mongo/models';

function loadEnvFile(name: string) {
  const path = resolve(process.cwd(), name);
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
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

const DAYS = [8, 9, 11];

async function regenDay(day: number) {
  const { lesson, story } = await loadLessonAndStoryForImages(day);
  if (!lesson) throw new Error(`No lesson for day ${day}`);
  const targetLang = story?.target_lang ?? lesson.target_lang ?? 'pt-PT';
  const manifest = buildImageManifest({
    pack: lesson.pack,
    story,
    day,
    targetLang,
  });
  const entries = manifest.filter((m) => numberCardDigit(m.key));
  if (!entries.length) {
    console.warn(`day ${day}: no num.* keys in manifest`);
    return;
  }

  const keys = entries.map((e) => e.key);
  console.log(`\n=== day ${day}: ${keys.length} number cards ===`);
  console.log(keys.join(', '));

  await V2ImageModel().updateMany(
    { key: { $in: keys } },
    {
      $set: { status: 'flagged', reason: 'force regen number digit prompts' },
      $unset: { generating_started_at: 1 },
    },
  );

  for (const entry of entries) {
    const key = entry.key;
    const digit = numberCardDigit(key)!;
    const resolved = await resolveImageScene({
      day,
      key,
      itemId: entry.itemId,
      targetLang,
      force: true,
    });
    if (!resolved.scenePrompt) {
      console.warn(key, 'no authored scenePrompt — skip');
      continue;
    }
    const spec = specFromAuthoredScene({
      scenePrompt: resolved.scenePrompt,
      characters: resolved.characters,
      ratio: resolved.ratio,
      kind: resolved.kind,
      theme: resolved.theme,
      digit,
    });
    console.log(
      '— generate',
      key,
      '—',
      resolved.scenePrompt.slice(0, 72),
    );
    const usedBy = [
      `lesson:${lesson.target_lang}.day-${String(day).padStart(2, '0')}.v${lesson.version}`,
    ];
    const result = await generateContentImage({
      key,
      spec,
      usedBy,
      force: true,
      scenePrompt: resolved.scenePrompt,
      promptSource: resolved.source,
      ratio: resolved.ratio ?? undefined,
    });
    console.log(
      '  ',
      result.doc.status,
      result.doc.url ?? '',
      result.reason ?? '',
    );
  }
}

async function main() {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  for (const day of DAYS) {
    await regenDay(day);
  }
  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
