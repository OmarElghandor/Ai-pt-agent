import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2LibraryEpisodeModel } from '@/lib/v2/mongo/libraryModels';
import {
  LIBRARY_LANG,
  layoutFromFormat,
  type LibraryEpisodeView,
  type LibraryFormat,
  type LibraryLine,
} from '@/lib/v2/library/types';
import { SENHORIO_CHAMADA_FIXTURE } from '@/lib/v2/library/fixtures/senhorioChamada';
import { isV2DevAllowed } from '@/lib/v2/flags';

export function mapPublishedToView(
  doc: Record<string, unknown>,
): LibraryEpisodeView | null {
  const format = doc.format as LibraryFormat | undefined;
  if (!format) return null;
  const layout =
    (doc.layout as 'stage' | 'transcript' | undefined) ??
    layoutFromFormat(format);
  const linesRaw = (doc.lines ?? []) as LibraryLine[];
  const ready = linesRaw.every(
    (l) => l?.timing && Array.isArray(l.tokens) && l.tl && l.speaker,
  );
  if (!ready) return null;
  const castRaw = (doc.cast ?? []) as {
    voice_key?: string;
    key?: string;
    role?: string;
    learner?: boolean;
    accent?: string;
  }[];
  return {
    slug: String(doc.slug),
    type: doc.type === 'story' ? 'story' : 'podcast',
    format,
    layout,
    target_level: Number(doc.target_level) || 1,
    title_tl: String(doc.title_tl ?? doc.slug),
    title_ar: String(doc.title_ar ?? doc.slug),
    intro_eg: doc.intro_eg ? String(doc.intro_eg) : undefined,
    hook_line: typeof doc.hook_line === 'number' ? doc.hook_line : 0,
    cast: castRaw.map((c, i) => ({
      key: c.key ?? c.voice_key ?? `s${i}`,
      name_tl: c.key ?? c.voice_key ?? `s${i}`,
      learner: Boolean(c.learner),
      accent:
        (c.accent as LibraryEpisodeView['cast'][0]['accent']) ??
        (i === 0 ? 'var(--color-v2-cast-a)' : 'var(--color-v2-cast-b)'),
    })),
    lines: linesRaw,
    portraits: {},
  };
}

export type LibraryEpisodePayload =
  | {
      kind: 'ready';
      episode: LibraryEpisodeView;
      duration_s: number;
    }
  | {
      kind: 'coming_soon';
      title_ar: string;
      format: LibraryFormat;
      layout: string;
    }
  | { kind: 'not_found' };

export async function loadLibraryEpisode(
  slug: string,
): Promise<LibraryEpisodePayload> {
  if (slug === SENHORIO_CHAMADA_FIXTURE.slug) {
    if (!isV2DevAllowed()) return { kind: 'not_found' };
    return {
      kind: 'ready',
      episode: SENHORIO_CHAMADA_FIXTURE,
      duration_s: SENHORIO_CHAMADA_FIXTURE.lines.at(-1)!.timing.end,
    };
  }

  if (!mongoConfigured()) return { kind: 'not_found' };
  await connectMongo();
  const doc = await V2LibraryEpisodeModel()
    .findOne({ target_lang: LIBRARY_LANG, slug, status: 'published' })
    .sort({ version: -1 })
    .lean();
  if (!doc) return { kind: 'not_found' };

  const format = (doc as { format?: LibraryFormat }).format;
  const layout =
    (doc as { layout?: string }).layout ??
    (format ? layoutFromFormat(format) : 'transcript');

  if (layout === 'stage') {
    const view = mapPublishedToView(doc as unknown as Record<string, unknown>);
    if (view) {
      return {
        kind: 'ready',
        episode: view,
        duration_s: view.lines.at(-1)?.timing.end ?? 0,
      };
    }
    return {
      kind: 'coming_soon',
      title_ar: String((doc as { title_ar?: string }).title_ar ?? slug),
      format: format ?? 'phone_call',
      layout: String(layout),
    };
  }

  const view = mapPublishedToView(doc as unknown as Record<string, unknown>);
  if (view) {
    return {
      kind: 'ready',
      episode: view,
      duration_s: view.lines.at(-1)?.timing.end ?? 0,
    };
  }

  return {
    kind: 'coming_soon',
    title_ar: String((doc as { title_ar?: string }).title_ar ?? slug),
    format: format ?? 'phone_call',
    layout: String(layout),
  };
}
