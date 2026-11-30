/**
 * Format beat templates + level ladder (14e §2.1, §5). Pure; no DB.
 */
import {
  LIBRARY_FORMATS,
  layoutFromFormat,
  type LibraryFormat,
  type LibraryType,
} from './types';

export { LIBRARY_FORMATS, layoutFromFormat };

/** Beat template lines for the brief editor (Arabic/English short labels). */
export const FORMAT_BEAT_TEMPLATES: Record<LibraryFormat, string[]> = {
  situation: [
    'Arrive and greet (who is who is clear from the first two lines).',
    'The main errand, step by step (from the brief).',
    '2–4 real moments inside the errand.',
    'Pay / finish.',
    'A short natural goodbye.',
  ],
  gym: [
    'Arrive: locker or reception, one short exchange.',
    'Warm-up or first machine: someone is on it → a moment.',
    'Sharing a machine or asking for a weight → moment.',
    'Overheard: the trainer or two other people (hears).',
    'Someone asks the learner.',
    'Finish: a short goodbye to a regular.',
  ],
  queue: [
    'Someone joins the line; a first remark.',
    'Small talk grows: where from, live near, what buying.',
    'A shared reaction to something happening.',
    '"O próximo!" interrupts; a quick goodbye.',
  ],
  phone_call: [
    'Ring and answer; both sides say who they are.',
    'The reason for the call.',
    'Information exchange with at least one repair.',
    'A decision or appointment, confirmed back.',
    'Goodbye on the phone.',
  ],
  chat: [
    'Greeting and 2–3 lines of banter.',
    'Topic announced.',
    'Word echo: 4–6 key words, each said then repeated.',
    '3–4 segments (question → story → reaction → fact → preference).',
    'Wrap-up in two lines and até à próxima.',
  ],
  radio: [
    'Host opens: fixed opening line, time of day, topic.',
    'The topic in 3–4 lines.',
    'First caller: name, where from, experience; host reacts.',
    'Second caller (levels 4–5) with a different view.',
    'Host tip, thanks callers, fixed closing line.',
  ],
  class: [
    'Teacher greets and asks a hook question.',
    'Explanation with 2–3 real-life examples.',
    'A student asks; another tries and errs; teacher corrects kindly.',
    'Quick recap: three points, said slowly.',
    'Mission for the week and goodbye.',
  ],
};

export const FORMAT_TYPE: Record<LibraryFormat, LibraryType> = {
  situation: 'story',
  gym: 'story',
  queue: 'story',
  phone_call: 'podcast',
  chat: 'podcast',
  radio: 'podcast',
  class: 'story',
};

export const FORMAT_LABEL_AR: Record<LibraryFormat, string> = {
  situation: 'موقف',
  gym: 'في الجيم',
  queue: 'في الطابور',
  phone_call: 'مكالمة',
  chat: 'دردشة',
  radio: 'راديو',
  class: 'المدرّس بيشرح',
};

/** 14e §5 ladder row (for prompt + admin hints). */
export type LevelLadderRow = {
  length: string;
  formats: LibraryFormat[];
  speakers: string;
  fillers: string;
  interruptions: string;
  self_repair: string;
  moments_min: number;
};

export const LEVEL_LADDER: Record<number, LevelLadderRow> = {
  1: {
    length: '~3 min',
    formats: ['situation', 'class'],
    speakers: '2',
    fillers: 'few',
    interruptions: 'none',
    self_repair: 'none',
    moments_min: 2,
  },
  2: {
    length: '3–4 min',
    formats: ['situation', 'gym', 'queue', 'class'],
    speakers: '2–3',
    fillers: 'some',
    interruptions: '≤2',
    self_repair: 'none',
    moments_min: 3,
  },
  3: {
    length: '~4 min',
    formats: ['phone_call', 'chat', 'gym', 'situation'],
    speakers: '2–3',
    fillers: 'normal',
    interruptions: '≤2',
    self_repair: 'some',
    moments_min: 3,
  },
  4: {
    length: '4–5 min',
    formats: ['radio', 'chat', 'phone_call', 'situation'],
    speakers: '2–3',
    fillers: 'normal',
    interruptions: 'natural',
    self_repair: 'some',
    moments_min: 3,
  },
  5: {
    length: '~5 min',
    formats: ['chat', 'radio', 'phone_call'],
    speakers: '3',
    fillers: 'natural',
    interruptions: 'natural',
    self_repair: 'natural',
    moments_min: 3,
  },
};

export function isLibraryFormat(v: unknown): v is LibraryFormat {
  return (
    typeof v === 'string' &&
    (LIBRARY_FORMATS as readonly string[]).includes(v)
  );
}

export function beatTemplateFor(format: LibraryFormat): string[] {
  return [...FORMAT_BEAT_TEMPLATES[format]];
}

export function expectedBeatCount(format: LibraryFormat): number {
  return FORMAT_BEAT_TEMPLATES[format].length;
}

export function levelLadderHint(level: number): string {
  const row = LEVEL_LADDER[level] ?? LEVEL_LADDER[3]!;
  return [
    `Length ${row.length}`,
    `Speakers ${row.speakers}`,
    `Fillers/backchannels: ${row.fillers}`,
    `Interruptions: ${row.interruptions}`,
    `Self-repair: ${row.self_repair}`,
    `Real moments min: ${row.moments_min}`,
  ].join('; ');
}

export function speakerRangeHint(format: LibraryFormat): string {
  switch (format) {
    case 'situation':
    case 'queue':
      return '2–3 speakers';
    case 'gym':
      return '2–4 speakers';
    case 'phone_call':
      return '2 (+ optional recorded voice)';
    case 'chat':
      return '2 fixed hosts (ines, nour)';
    case 'radio':
      return 'host + 1–2 callers';
    case 'class':
      return 'teacher + 2 students';
  }
}
