/**
 * Create a blank draft episode + brief (14g AP1 · حلقة جديدة).
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2LibraryBriefModel,
  V2LibraryEpisodeModel,
} from '@/lib/v2/mongo/libraryModels';
import { beatTemplateFor, FORMAT_TYPE } from './formatBeats';
import { defaultStages } from './stages';
import {
  LIBRARY_FORMATS,
  LIBRARY_LANG,
  layoutFromFormat,
  type LibraryFormat,
} from './types';

export class CreateEpisodeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export type CreateEpisodeInput = {
  slug: string;
  format: LibraryFormat;
  target_level: number;
  title_ar?: string;
  title_tl?: string;
  intro_eg?: string;
};

function slugify(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function normalizeCreateEpisodeInput(raw: unknown): CreateEpisodeInput {
  const body = (raw ?? {}) as Record<string, unknown>;
  const slug = slugify(String(body.slug ?? ''));
  if (!slug || slug.length < 2) {
    throw new CreateEpisodeError('slug مطلوب', 400, 'slug');
  }
  const format = String(body.format ?? 'situation') as LibraryFormat;
  if (!(LIBRARY_FORMATS as readonly string[]).includes(format)) {
    throw new CreateEpisodeError('format غلط', 400, 'format');
  }
  const level = Number(body.target_level ?? 1);
  if (!Number.isInteger(level) || level < 1 || level > 5) {
    throw new CreateEpisodeError('المستوى من ١ لـ ٥', 400, 'target_level');
  }
  return {
    slug,
    format,
    target_level: level,
    title_ar: typeof body.title_ar === 'string' ? body.title_ar.trim() : '',
    title_tl: typeof body.title_tl === 'string' ? body.title_tl.trim() : '',
    intro_eg: typeof body.intro_eg === 'string' ? body.intro_eg.trim() : '',
  };
}

export async function createEpisode(
  raw: unknown,
  opts: { lang?: string; by?: string; now?: Date } = {},
) {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const lang = opts.lang ?? LIBRARY_LANG;
  const now = opts.now ?? new Date();
  const input = normalizeCreateEpisodeInput(raw);

  const existing = await V2LibraryBriefModel().findOne({
    target_lang: lang,
    slug: input.slug,
  });
  if (existing) {
    throw new CreateEpisodeError('الـ slug موجود', 409, 'slug_exists');
  }

  const type = FORMAT_TYPE[input.format];
  const layout = layoutFromFormat(input.format);
  const beats = beatTemplateFor(input.format);

  const maxNumber = await V2LibraryBriefModel()
    .find({ target_lang: lang })
    .sort({ number: -1 })
    .limit(1)
    .select('number')
    .lean();
  const number = (maxNumber[0]?.number ?? 0) + 1;

  const maxSort = await V2LibraryBriefModel()
    .find({ target_lang: lang, target_level: input.target_level })
    .sort({ sort_order: -1 })
    .limit(1)
    .select('sort_order')
    .lean();
  const sort_order = (maxSort[0]?.sort_order ?? 0) + 1;

  const brief = await V2LibraryBriefModel().create({
    target_lang: lang,
    slug: input.slug,
    number,
    type,
    format: input.format,
    target_level: input.target_level,
    intro_eg: input.intro_eg || '',
    cast: [],
    places: [],
    beats,
    must_have_phrases: [],
    moments: [],
    linked_episode: null,
    status: 'draft',
    sort_order,
    admin_edited: true,
  });

  const episode = await V2LibraryEpisodeModel().create({
    target_lang: lang,
    slug: input.slug,
    version: 1,
    status: 'draft',
    type,
    format: input.format,
    layout,
    target_level: input.target_level,
    title_tl: input.title_tl || null,
    title_ar: input.title_ar || null,
    intro_eg: input.intro_eg || '',
    cast: [],
    stages: defaultStages(now),
    lines: [],
    notes: [],
    warnings: [],
    costs: {},
    published_version: null,
    draft_version: 1,
    sort_order,
    audit: [
      {
        action: 'create',
        by: opts.by ?? null,
        at: now,
      },
    ],
  });

  return {
    slug: brief.slug,
    number: brief.number,
    version: episode.version,
    format: input.format,
    layout,
    target_level: input.target_level,
  };
}
