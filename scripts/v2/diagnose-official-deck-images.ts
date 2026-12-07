/**
 * Read-only: image status/reasons for an official deck's used_by keys,
 * plus style anchors and env flags. No generation.
 *
 *   npx tsx --env-file=.env scripts/v2/diagnose-official-deck-images.ts
 *   npx tsx --env-file=.env scripts/v2/diagnose-official-deck-images.ts --deck-id=…
 */
import { connectMongo, mongoConfigured } from '../../lib/mongo';
import { V2ImageModel } from '../../lib/v2/mongo/models';
import {
  STYLE_ANCHOR_KEY,
  STYLE_ANCHOR_OBJECT_KEY,
} from '../../lib/v2/images/keys';
import { cloudinaryConfigured } from '../../lib/v2/images/storage';

const DEFAULT_DECK = '6b0b3d84586d5ebf79e93772';

function argValue(flag: string): string | null {
  const hit = process.argv.find((a) => a.startsWith(`${flag}=`));
  return hit ? hit.slice(flag.length + 1) : null;
}

function summarizeAnchor(
  d: {
    key?: string;
    status?: string;
    url?: string | null;
    reason?: string | null;
  } | null,
) {
  if (!d) return null;
  const url = d.url ? String(d.url) : null;
  let host: string | null = null;
  let local = false;
  if (url) {
    try {
      if (
        url.startsWith('/') ||
        url.startsWith('file:') ||
        url.includes('localhost')
      ) {
        local = true;
      } else {
        host = new URL(url).host;
      }
    } catch {
      local = true;
      host = '(unparseable)';
    }
  }
  return {
    key: d.key,
    status: d.status,
    url: url ? url.slice(0, 160) : null,
    host,
    local,
    reason: d.reason ?? null,
  };
}

async function main() {
  const deckId = argValue('--deck-id') || DEFAULT_DECK;
  const usedBy = `official:${deckId}`;

  console.log(
    JSON.stringify(
      {
        mongo: mongoConfigured(),
        cloudinary: cloudinaryConfigured(),
        openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
      },
      null,
      2,
    ),
  );

  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  await connectMongo();

  const docs = await V2ImageModel()
    .find({ used_by: usedBy })
    .select({ key: 1, status: 1, reason: 1, url: 1, kind: 1 })
    .lean();

  const byStatus: Record<string, number> = {};
  const byStatusReason: Record<string, number> = {};
  for (const d of docs) {
    const s = String(d.status ?? '?');
    byStatus[s] = (byStatus[s] ?? 0) + 1;
    const r = String(d.reason ?? '(none)').slice(0, 120);
    const k = `${s}|${r}`;
    byStatusReason[k] = (byStatusReason[k] ?? 0) + 1;
  }
  const topReasons = Object.entries(byStatusReason)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([k, n]) => {
      const [status, reason] = k.split('|');
      return { status, reason, n };
    });

  const scene = await V2ImageModel().findOne({ key: STYLE_ANCHOR_KEY }).lean();
  const object = await V2ImageModel()
    .findOne({ key: STYLE_ANCHOR_OBJECT_KEY })
    .lean();

  console.log(
    JSON.stringify(
      {
        usedBy,
        total: docs.length,
        byStatus,
        topReasons,
        sceneAnchor: summarizeAnchor(scene),
        objectAnchor: summarizeAnchor(object),
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
