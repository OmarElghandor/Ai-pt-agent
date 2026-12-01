/**
 * Pretty JSON brief editor shape for 14h simple admin.
 * Maps between textarea JSON and BriefInput / DB fields.
 */
import { createHash } from 'node:crypto';
import {
  BriefValidationError,
  normalizeBriefInput,
  type BriefInput,
} from './briefRules';
import { loadVoiceMetaFromDisk } from './voiceResolve';

/** Fields Omar edits in the monospace textarea (14h §1.2). */
export type BriefEditorJson = {
  format?: string | null;
  type?: string;
  level: number;
  setup: string;
  cast: { role: string; voice: string; learner?: boolean }[];
  beats: string[];
  moments: {
    id?: string;
    direction: string;
    text: string;
    must_say?: string;
    bank_id?: string | null;
  }[];
  notes?: string;
  linked_episode?: string | null;
  places?: string[];
  must_have_phrases?: string[];
};

export function briefToEditorJson(brief: {
  type?: string;
  format?: string | null;
  target_level: number;
  intro_eg?: string;
  cast?: { voice_key?: string; role_eg?: string; learner?: boolean }[];
  beats?: string[];
  moments?: {
    id?: string;
    eg?: string;
    direction?: string;
    must_say?: string;
    bank_id?: string | null;
  }[];
  notes_admin?: string | null;
  linked_episode?: string | null;
  places?: string[];
  must_have_phrases?: string[];
}): BriefEditorJson {
  return {
    format: brief.format ?? null,
    type: brief.type,
    level: brief.target_level,
    setup: brief.intro_eg ?? '',
    cast: (brief.cast ?? []).map((c) => ({
      role: c.role_eg ?? '',
      voice: c.voice_key ?? '',
      learner: Boolean(c.learner),
    })),
    beats: brief.beats ?? [],
    moments: (brief.moments ?? []).map((m) => ({
      id: m.id,
      direction: m.direction ?? 'none',
      text: m.eg ?? '',
      must_say: m.must_say ?? '',
      bank_id: m.bank_id ?? null,
    })),
    notes: brief.notes_admin ?? '',
    linked_episode: brief.linked_episode ?? null,
    places: brief.places ?? [],
    must_have_phrases: brief.must_have_phrases ?? [],
  };
}

/** Convert editor JSON → raw shape that normalizeBriefInput accepts. */
export function editorJsonToRaw(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BriefValidationError('الـ JSON لازم يكون object');
  }
  const r = raw as Record<string, unknown>;
  const castIn = Array.isArray(r.cast) ? r.cast : null;
  if (!castIn) throw new BriefValidationError('cast لازم يكون array', 'cast');
  const momentsIn = Array.isArray(r.moments) ? r.moments : null;
  if (!momentsIn) {
    throw new BriefValidationError('moments لازم يكون array', 'moments');
  }

  const cast = castIn.map((c, i) => {
    if (!c || typeof c !== 'object') {
      throw new BriefValidationError(`cast[${i}] غلط`, 'cast');
    }
    const row = c as Record<string, unknown>;
    const voice =
      typeof row.voice === 'string'
        ? row.voice
        : typeof row.voice_key === 'string'
          ? row.voice_key
          : '';
    const role =
      typeof row.role === 'string'
        ? row.role
        : typeof row.role_eg === 'string'
          ? row.role_eg
          : '';
    return {
      voice_key: voice.trim(),
      role_eg: role.trim(),
      learner: Boolean(row.learner),
    };
  });

  const moments = momentsIn.map((m, i) => {
    if (!m || typeof m !== 'object') {
      throw new BriefValidationError(`moments[${i}] غلط`, 'moments');
    }
    const row = m as Record<string, unknown>;
    const text =
      typeof row.text === 'string'
        ? row.text
        : typeof row.eg === 'string'
          ? row.eg
          : '';
    const id =
      typeof row.id === 'string' && row.id.trim()
        ? row.id.trim()
        : `m${i + 1}`;
    return {
      id,
      eg: text,
      direction: typeof row.direction === 'string' ? row.direction : 'none',
      must_say: typeof row.must_say === 'string' ? row.must_say : '',
      bank_id: row.bank_id ?? null,
    };
  });

  const level =
    typeof r.level === 'number'
      ? r.level
      : typeof r.target_level === 'number'
        ? r.target_level
        : Number(r.level ?? r.target_level);

  const setup =
    typeof r.setup === 'string'
      ? r.setup
      : typeof r.intro_eg === 'string'
        ? r.intro_eg
        : '';

  const notes =
    typeof r.notes === 'string'
      ? r.notes
      : typeof r.notes_admin === 'string'
        ? r.notes_admin
        : undefined;

  return {
    type: r.type,
    format: r.format ?? null,
    target_level: level,
    intro_eg: setup,
    cast,
    places: r.places ?? [],
    beats: r.beats ?? [],
    must_have_phrases: r.must_have_phrases ?? [],
    moments,
    linked_episode: r.linked_episode ?? null,
    notes_admin: notes,
  };
}

/** Validate editor JSON → BriefInput, including voice registry check. */
export function parseEditorBrief(
  raw: unknown,
  opts?: { voiceKeys?: Set<string> },
): BriefInput {
  const normalized = normalizeBriefInput(editorJsonToRaw(raw));
  const known =
    opts?.voiceKeys ??
    new Set(loadVoiceMetaFromDisk().map((v) => v.key));
  for (let i = 0; i < normalized.cast.length; i++) {
    const key = normalized.cast[i].voice_key;
    if (!known.has(key)) {
      throw new BriefValidationError(
        `cast[${i}].voice: مش موجود في الأصوات`,
        `cast[${i}].voice`,
      );
    }
  }
  return normalized;
}

/** Stable hash of brief content used to detect rescript need (14h §2). */
export function briefContentHash(input: BriefInput): string {
  const stable = {
    type: input.type,
    format: input.format ?? null,
    target_level: input.target_level,
    intro_eg: input.intro_eg,
    cast: input.cast.map((c) => ({
      voice_key: c.voice_key,
      role_eg: c.role_eg,
      learner: c.learner,
    })),
    places: input.places,
    beats: input.beats,
    must_have_phrases: input.must_have_phrases,
    moments: input.moments.map((m) => ({
      id: m.id,
      eg: m.eg,
      direction: m.direction,
      must_say: m.must_say,
      bank_id: m.bank_id ?? null,
    })),
    linked_episode: input.linked_episode,
    notes_admin: input.notes_admin ?? '',
  };
  return createHash('sha256')
    .update(JSON.stringify(stable))
    .digest('hex')
    .slice(0, 24);
}

export type SimpleListStatus = 'draft' | 'has_lesson' | 'published';

export function simpleListStatus(ep: {
  status?: string;
  stages?: { script?: { status?: string } };
  lines?: unknown[];
}): SimpleListStatus {
  if (ep.status === 'published') return 'published';
  const hasScript =
    ep.stages?.script?.status === 'ready' ||
    (Array.isArray(ep.lines) && ep.lines.length > 0);
  return hasScript ? 'has_lesson' : 'draft';
}

export const SIMPLE_STATUS_LABEL: Record<SimpleListStatus, string> = {
  draft: 'مسودة',
  has_lesson: 'فيه درس',
  published: 'منشور',
};
