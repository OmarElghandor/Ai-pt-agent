import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { mongoConfigured, connectMongo } from '@/lib/mongo';
import {
  V2LibraryEpisodeModel,
  V2LibraryJobModel,
  V2LibrarySettingsModel,
  V2LibraryTtsUsageModel,
} from '@/lib/v2/mongo/libraryModels';
import {
  buildDailyBars,
  buildEpisodeCostTable,
  monthKey,
  round4,
  type JobCostRow,
} from '@/lib/v2/library/costSummary';
import { LIBRARY_LANG } from '@/lib/v2/library/types';
import { resolveLibraryTtsSettings } from '@/lib/v2/library/voiceResolve';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  await connectMongo();

  const url = new URL(req.url);
  const monthParam = url.searchParams.get('month');
  const now = new Date();
  const month =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : monthKey(now);

  const jobs = await V2LibraryJobModel()
    .find({ target_lang: LIBRARY_LANG, status: 'done' })
    .lean();

  const jobRows: JobCostRow[] = jobs.map((j) => ({
    kind: String(j.kind),
    episode_slug: String(j.episode_slug),
    usd: Number((j.cost as { usd?: number } | undefined)?.usd ?? 0),
    chars: Number((j.cost as { chars?: number } | undefined)?.chars ?? 0) || undefined,
    at: (j as { finished_at?: Date; updatedAt?: Date; createdAt?: Date }).finished_at
      ?? (j as { updatedAt?: Date }).updatedAt
      ?? (j as { createdAt?: Date }).createdAt
      ?? new Date(0),
  }));

  let claudeUsd = 0;
  let imageUsd = 0;
  const perEpisode: Record<string, number> = {};
  for (const j of jobRows) {
    if (monthKey(typeof j.at === 'string' ? new Date(j.at) : j.at) !== month) {
      continue;
    }
    perEpisode[j.episode_slug] = (perEpisode[j.episode_slug] ?? 0) + j.usd;
    if (
      j.kind === 'library_script' ||
      j.kind === 'library_line_rewrite' ||
      j.kind === 'library_tokens'
    ) {
      claudeUsd += j.usd;
    }
    if (j.kind === 'library_image') imageUsd += j.usd;
  }

  const [y, m] = month.split('-').map(Number);
  const monthStart = new Date(Date.UTC(y, m - 1, 1));
  const monthEnd = new Date(Date.UTC(y, m, 1));
  const tts = await V2LibraryTtsUsageModel()
    .find({
      target_lang: LIBRARY_LANG,
      $or: [
        { month },
        { createdAt: { $gte: monthStart, $lt: monthEnd } },
      ],
    })
    .lean()
    .catch(async () =>
      V2LibraryTtsUsageModel().find({ target_lang: LIBRARY_LANG }).lean(),
    );

  let elevenChars = 0;
  for (const row of tts) {
    const rowMonth =
      (row as { month?: string }).month ??
      monthKey(
        (row as { createdAt?: Date }).createdAt ??
          (row as { day?: Date }).day ??
          new Date(0),
      );
    if (rowMonth === month || !(row as { month?: string }).month) {
      elevenChars += row.chars ?? 0;
    }
  }

  const settings = await V2LibrarySettingsModel()
    .findOne({ target_lang: LIBRARY_LANG })
    .lean();
  const ttsEnv = resolveLibraryTtsSettings();
  const monthlyCap =
    ttsEnv.monthlyCharLimit ?? settings?.monthly_char_limit ?? null;

  const episodes = await V2LibraryEpisodeModel()
    .find({ target_lang: LIBRARY_LANG })
    .select('slug costs')
    .lean();

  const daily = buildDailyBars(jobRows, month);
  const episode_table = buildEpisodeCostTable(
    episodes.map((e) => ({
      slug: e.slug,
      costs: (e.costs as Record<string, unknown>) ?? {},
    })),
    perEpisode,
  );

  return NextResponse.json({
    month,
    claude_usd: round4(claudeUsd),
    elevenlabs_chars: elevenChars,
    image_usd: round4(imageUsd),
    per_episode: perEpisode,
    episode_costs: episodes.map((e) => ({
      slug: e.slug,
      costs: e.costs ?? {},
    })),
    episode_table,
    daily,
    monthly_cap: monthlyCap,
    monthly_used: elevenChars,
    jobs_total_usd: round4(
      Object.values(perEpisode).reduce((a, b) => a + b, 0),
    ),
  });
}
