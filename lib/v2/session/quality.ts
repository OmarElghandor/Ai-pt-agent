import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parsePtReply, serializeChatReply } from '@/lib/v2/chat/parsePtSpans';
import { formatLearnerLine } from '@/lib/v2/chat/prompt';
import type { V2User } from '@/lib/v2/auth/types';
import { loadTopicMap, normalizeTopicTl, type TopicMap } from './topicMap';
import type { LearnerFact, NourSession } from './types';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const PT_STOP = new Set(
  [
    'a', 'o', 'as', 'os', 'um', 'uma', 'de', 'do', 'da', 'dos', 'das', 'em', 'no',
    'na', 'e', 'é', 'eu', 'tu', 'ele', 'ela', 'que', 'por', 'para', 'com', 'se',
    'me', 'te', 'lhe', 'já', 'ja', 'não', 'nao', 'sim', 'muito', 'mais', 'bem',
    'hoje', 'também', 'tambem', 'porque', 'quando', 'como', 'vais', 'vai', 'é',
  ].map((word) => normalizeTopicTl(word)),
);

const SHORT_OK = new Set(
  [
    'a', 'o', 'as', 'os', 'um', 'e', 'é', 'de', 'do', 'da', 'em', 'no', 'na',
    'eu', 'tu', 'se', 'me', 'te', 'há', 'ha', 'já', 'ja', 'ou', 'ao', 'à', 'às',
    'aos', 'dos', 'das', 'lhe', 'por', 'com', 'que', 'não', 'nao', 'sim',
  ].map((word) => normalizeTopicTl(word)),
);

const PLACE_HABIT: Array<{ keys: string[]; markers: RegExp }> = [
  {
    keys: ['praia', 'beach', 'شاطئ', 'الشاطئ', 'بحر', 'البحر'],
    markers: /praia|beach|شاطئ|بحر/i,
  },
  {
    keys: ['ginasio', 'gym', 'جيم', 'الجيم'],
    markers: /gin[aá]sio|gym|جيم/i,
  },
  {
    keys: ['alexandria', 'إسكندرية', 'اسكندرية', 'الإسكندرية'],
    markers: /alexandria|[إا]سكندرية/i,
  },
  {
    keys: ['lisboa', 'lisbon', 'لشبونة'],
    markers: /lisboa|lisbon|لشبونة/i,
  },
];

export function seasonForMonth(monthIndex: number): string {
  if (monthIndex === 11 || monthIndex <= 1) return 'winter';
  if (monthIndex <= 4) return 'spring';
  if (monthIndex <= 7) return 'summer';
  return 'autumn';
}

export function sessionNowLine(date = new Date()): string {
  const month = MONTHS[date.getMonth()] ?? 'December';
  return `Now: ${month}, ${seasonForMonth(date.getMonth())}`;
}

export function arabicNameOf(user: V2User): string {
  const raw =
    user.name?.trim().split(/\s+/)[0] || user.username?.trim() || 'Omar';
  if (/[\u0600-\u06FF]/.test(raw)) return raw;
  const line = formatLearnerLine({ user, day: 1, recentWords: [] });
  const match = line.match(/\/\s*([\u0600-\u06FF]+)/);
  return match?.[1] ?? 'عمر';
}

export function buildSessionLearnerLine(
  user: V2User,
  baseLine: string,
  date = new Date(),
): string {
  const nameLine = formatLearnerLine({
    user,
    day: 1,
    recentWords: [],
  });
  const name =
    nameLine.replace(/^Learner:\s*/, '').split(',')[0]?.trim() || 'Omar / عمر';
  const source = baseLine.trim() || nameLine;
  const gender =
    source.match(/gender\s+(male|female)/i)?.[0] ??
    nameLine.match(/gender\s+(male|female)/i)?.[0] ??
    'gender male';
  const level =
    source.match(/level\s+[^.,]+(?:, studied up to day \d+)?/i)?.[0] ??
    nameLine.match(/level\s+[^.,]+(?:, studied up to day \d+)?/i)?.[0] ??
    'level A1';
  return `Learner: ${name}, ${gender}, ${level}. ${sessionNowLine(date)}.`;
}

export function nameVariants(arabicName: string): string[] {
  if (!arabicName || arabicName.endsWith('و')) return [];
  return [`${arabicName}و`];
}

const ARABIC_WORD = /[\u0621-\u064A\u0671]+/g;

export function wrongNameHits(text: string, arabicName: string): string[] {
  const variants = new Set(nameVariants(arabicName));
  const words = text.match(ARABIC_WORD) ?? [];
  return words.filter((word) => variants.has(word));
}

export function replaceWrongName(text: string, arabicName: string): string {
  const variants = new Set(nameVariants(arabicName));
  return text.replace(ARABIC_WORD, (word) =>
    variants.has(word) ? arabicName : word,
  );
}

const CITY_MARKERS: Array<{ keys: string[]; markers: RegExp }> = [
  { keys: ['lisboa', 'lisbon', 'لشبونة'], markers: /lisboa|lisbon|لشبونة/i },
  { keys: ['cairo', 'cairo', 'القاهرة'], markers: /cairo|القاهرة/i },
  { keys: ['egito', 'egypt', 'مصر'], markers: /\begito\b|\begypt\b|مصر/i },
  {
    keys: ['alexandria', 'إسكندرية', 'اسكندرية', 'الإسكندرية'],
    markers: /alexandria|[إا]سكندرية/i,
  },
  {
    keys: ['portugal', 'البرتغال'],
    markers: /\bportugal\b|(?<![\u0621-\u064A])(?:[وبلف])?البرتغال(?![\u0621-\u064A])/i,
  },
];

export function namedCityWithoutLearner(
  reply: string,
  session: NourSession,
): string | null {
  const learnerBlob = [
    ...session.messages
      .filter((message) => message.role === 'user')
      .map((message) => message.text),
    ...session.notebook.learner_facts.map((fact) => fact.text),
  ]
    .join('\n')
    .toLowerCase();
  for (const row of CITY_MARKERS) {
    if (!row.markers.test(reply)) continue;
    const namedByLearner = row.keys.some((key) =>
      learnerBlob.includes(key.toLowerCase()),
    );
    if (!namedByLearner) {
      const hit = reply.match(row.markers);
      return hit?.[0] ?? row.keys[0] ?? 'city';
    }
  }
  return null;
}

export function masculineSelfForm(reply: string): string | null {
  const hit = reply.match(/عايز(?!ة)|متحمس(?!ة)|فاكر(?!ة)/);
  return hit?.[0] ?? null;
}

function contentWords(question: string): string[] {
  const latin = question
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((word) => normalizeTopicTl(word))
    .filter((word) => word && !PT_STOP.has(word));
  const arabic = question.match(/[\u0600-\u06FF]+/g) ?? [];
  return [...latin, ...arabic];
}

export function questionOverlap(a: string, b: string): number {
  const left = contentWords(a);
  const right = new Set(contentWords(b));
  if (!left.length || !right.size) return 0;
  const hit = left.filter((word) => right.has(word)).length;
  return hit / Math.max(left.length, right.size);
}

export function nourQuestionText(text: string): string {
  const lines = parsePtReply(text);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]?.text.trim() ?? '';
    if (/[?؟]\s*$/.test(line)) return line;
  }
  return '';
}

export function repeatsRecentQuestion(session: NourSession, reply: string): boolean {
  const question = nourQuestionText(reply);
  if (!question) return false;
  const previous = session.messages
    .filter((message) => message.role === 'assistant')
    .map((message) => nourQuestionText(message.text))
    .filter(Boolean)
    .slice(-6);
  return previous.some((prior) => questionOverlap(question, prior) >= 0.6);
}

function planWords(session: NourSession, map: TopicMap): string[] {
  const layer = map.layers[session.layer_index] ?? map.layers[0];
  const fromPlan = session.notebook.block_plan.introduce.map((word) => word.tl);
  const fromLayer = layer?.words.map((word) => word.tl) ?? [];
  return [...new Set([...fromPlan, ...fromLayer])];
}

export function stuckOnPlanWord(session: NourSession, map: TopicMap): boolean {
  const questions = session.messages
    .filter((message) => message.role === 'assistant')
    .map((message) => nourQuestionText(message.text))
    .filter(Boolean)
    .slice(-3);
  if (questions.length < 3) return false;
  return planWords(session, map).some((word) =>
    questions.every((question) =>
      normalizeTopicTl(question).includes(normalizeTopicTl(word)),
    ),
  );
}

export function learnerRepeatedAnswer(session: NourSession): boolean {
  const users = session.messages
    .filter((message) => message.role === 'user')
    .map((message) => message.text.trim().toLowerCase());
  if (users.length < 2) return false;
  return users.at(-1) === users.at(-2);
}

export function isStuck(session: NourSession, map: TopicMap): boolean {
  return stuckOnPlanWord(session, map) || learnerRepeatedAnswer(session);
}

function egyptianLines(text: string): string[] {
  return parsePtReply(text)
    .filter((line) => line.kind === 'eg')
    .map((line) => line.text.trim())
    .filter(Boolean);
}

function openerOf(line: string): { one: string; two: string } {
  const words = line.replace(/[،,]/g, ' ').split(/\s+/).filter(Boolean);
  return { one: words[0] ?? '', two: words.slice(0, 2).join(' ') };
}

export function trimEgyptianOpeners(
  session: NourSession,
  text: string,
): { text: string; trimmed: string[] } {
  const recent = session.messages
    .filter((message) => message.role === 'assistant')
    .flatMap((message) => egyptianLines(message.text))
    .slice(-3);
  const used = new Set<string>();
  for (const line of recent) {
    const opener = openerOf(line);
    if (opener.one) used.add(opener.one);
    if (opener.two) used.add(opener.two);
  }
  const parsed = parsePtReply(text);
  const lastIndex = parsed.length - 1;
  const hasPtBefore = (index: number) =>
    parsed.slice(0, index).some((row) => row.kind === 'pt' || row.kind === 'mix');
  const trimmed: string[] = [];
  const lines = parsed.map((line, index) => {
    if (line.kind !== 'eg') return line;
    // Never trim the first word off a trailing translation line (e.g. «ممتاز! بتمطر كتير؟»).
    if (index === lastIndex && hasPtBefore(index)) return line;
    const opener = openerOf(line.text);
    const dropTwo = opener.two && used.has(opener.two);
    const dropOne = opener.one && used.has(opener.one);
    if (!dropTwo && !dropOne) return line;
    const words = line.text.replace(/[،,]/g, ' ').split(/\s+/).filter(Boolean);
    const cut = dropTwo ? 2 : 1;
    const rest = words.slice(cut).join(' ').replace(/^[،,\s]+/, '').trim();
    trimmed.push(line.text);
    return { ...line, text: rest, spans: [{ kind: 'eg' as const, text: rest }] };
  });
  const kept = lines.filter((line) => line.text.trim());
  return {
    text: kept.length ? serializeChatReply(kept) : text,
    trimmed,
  };
}

export function enforceOneEgyptianLine(text: string): {
  text: string;
  dropped: string[];
} {
  const lines = parsePtReply(text);
  let keptEg = false;
  const dropped: string[] = [];
  const kept = lines.filter((line) => {
    if (line.kind === 'pt' || line.kind === 'mix') return true;
    if (!keptEg) {
      keptEg = true;
      return true;
    }
    dropped.push(line.text);
    return false;
  });
  return {
    text: kept.length ? serializeChatReply(kept) : text,
    dropped,
  };
}

let cachedA1: Set<string> | null = null;

function loadA1Core(): Set<string> {
  if (cachedA1) return cachedA1;
  const file = path.join(
    process.cwd(),
    'content/v2/vocab/pt-PT.vocab-groups.A1.json',
  );
  const found = new Set(SHORT_OK);
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    const walk = (value: unknown) => {
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) {
        value.forEach(walk);
        return;
      }
      const row = value as Record<string, unknown>;
      if (typeof row.tl === 'string') {
        for (const part of row.tl.split(/[^\p{L}\p{N}]+/u)) {
          const key = normalizeTopicTl(part);
          if (key) found.add(key);
        }
      }
      Object.values(row).forEach(walk);
    };
    walk(raw);
  } catch {
    /* A1 file missing: keep short function words */
  }
  cachedA1 = found;
  return found;
}

export function knownSessionWords(session: NourSession, map: TopicMap): Set<string> {
  const known = new Set(loadA1Core());
  for (const layer of map.layers) {
    for (const word of layer.words) {
      for (const part of word.tl.split(/[^\p{L}\p{N}]+/u)) {
        const key = normalizeTopicTl(part);
        if (key) known.add(key);
      }
    }
    for (const question of layer.questions) {
      for (const part of question.split(/[^\p{L}\p{N}]+/u)) {
        const key = normalizeTopicTl(part);
        if (key) known.add(key);
      }
    }
  }
  for (const fact of session.word_facts) {
    for (const part of fact.tl.split(/[^\p{L}\p{N}]+/u)) {
      const key = normalizeTopicTl(part);
      if (key) known.add(key);
    }
  }
  for (const message of session.messages) {
    for (const part of message.text.split(/[^\p{L}\p{N}]+/u)) {
      const key = normalizeTopicTl(part);
      if (key) known.add(key);
    }
  }
  return known;
}

function portugueseTokens(plain: string): string[] {
  return plain
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}-]+$/gu, ''))
    .filter(Boolean);
}

function tokenKnown(token: string, known: Set<string>): boolean {
  const key = normalizeTopicTl(token);
  if (!key) return true;
  return known.has(key);
}

function isKnownOrInflection(token: string, known: Set<string>): boolean {
  const key = normalizeTopicTl(token);
  if (!key) return true;
  if (known.has(key)) return true;
  // Common Portuguese plural/gender inflections of known A1/topic words (e.g. bonita -> bonitas)
  const stems: string[] = [];
  if (key.length > 4 && key.endsWith('s')) stems.push(key.slice(0, -1));
  if (key.length > 5 && key.endsWith('es')) stems.push(key.slice(0, -2));
  if (key.length > 4 && key.endsWith('as')) {
    stems.push(key.slice(0, -1), `${key.slice(0, -2)}o`, `${key.slice(0, -2)}a`);
  }
  if (key.length > 4 && key.endsWith('os')) {
    stems.push(key.slice(0, -1), `${key.slice(0, -2)}a`, `${key.slice(0, -2)}o`);
  }
  if (key.length > 4 && (key.endsWith('a') || key.endsWith('o'))) {
    stems.push(`${key.slice(0, -1)}o`, `${key.slice(0, -1)}a`);
  }
  return stems.some((stem) => known.has(stem));
}

function brokenPortugueseLine(plain: string, known: Set<string>): boolean {
  const tokens = portugueseTokens(plain);
  if (!tokens.length) return false;
  const latin = tokens.filter((token) => /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(token));
  if (!latin.length) return false;
  const last = latin.at(-1) ?? '';
  const lastIsName = /^[A-ZÀ-Ö]/.test(last);
  const completeSentence =
    latin.length >= 4 && /[.!]$/.test(plain.trim()) && last.length >= 4;
  if (last && !lastIsName && !completeSentence && !isKnownOrInflection(last, known)) {
    return true;
  }
  if (
    latin.some((token) => {
      const letters = token.replace(/[^\p{L}]/gu, '');
      return letters.length >= 1 && letters.length <= 3 && !tokenKnown(token, known);
    })
  ) {
    return true;
  }
  if (latin.some((token) => token.includes('-') && !tokenKnown(token, known))) {
    return true;
  }
  const words = plain.split(/\s+/).filter(Boolean);
  return words.length <= 3 && /é\.\s*$/i.test(plain);
}

export function cutPortugueseLine(
  text: string,
  known: Set<string>,
): { text: string; dropped: string | null } {
  const lines = text.split(/\n/);
  const kept: string[] = [];
  const dropped: string[] = [];
  for (const raw of lines) {
    if (!/<pt>/i.test(raw) && !/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(raw)) {
      kept.push(raw);
      continue;
    }
    const plain = raw.replace(/<\/?pt>/g, '').trim();
    if (brokenPortugueseLine(plain, known)) {
      dropped.push(raw);
      continue;
    }
    kept.push(raw);
  }
  if (!dropped.length) return { text, dropped: null };
  return { text: kept.join('\n').trim(), dropped: dropped.join('\n') };
}

function factBlob(facts: LearnerFact[]): string {
  return facts.map((fact) => fact.text).join(' \n ').toLowerCase();
}

/** Notebook facts plus what the learner actually said. */
export function learnerPlaceBlob(session: NourSession): string {
  return [
    factBlob(session.notebook.learner_facts),
    ...session.messages
      .filter((message) => message.role === 'user')
      .map((message) => message.text),
  ]
    .join('\n')
    .toLowerCase();
}

const SELF_CITY_CLAIM =
  /(?:eu\s+também\s+sou\s+de|também\s+sou\s+de|أنا\s+كمان\s+من|كمان\s+من)/i;

/**
 * Cities Nour must not name unless the learner did.
 * Portugal and Egito stay teachable in weather/season sentences
 * («No Egito está calor no verão»).
 */
const DROP_CITY_ROWS = CITY_MARKERS.filter(
  (row) => !row.keys.includes('portugal') && !row.keys.includes('egito'),
);

const HABIT_ROWS = PLACE_HABIT.filter(
  (row) =>
    row.keys.includes('praia') ||
    row.keys.includes('ginasio') ||
    row.keys.includes('gym'),
);

export function memoryInvention(
  reply: string,
  facts: LearnerFact[],
): string | null {
  const blob = factBlob(facts);
  for (const row of PLACE_HABIT) {
    if (!row.markers.test(reply)) continue;
    const allowed = row.keys.some((key) => blob.includes(key.toLowerCase()));
    if (!allowed) {
      const hit = reply.match(row.markers);
      return hit?.[0] ?? row.keys[0] ?? 'invented';
    }
  }
  return null;
}

export function dropInventedMemoryLine(reply: string, marker: string): string {
  const lines = parsePtReply(reply).filter(
    (line) => !line.text.toLowerCase().includes(marker.toLowerCase()),
  );
  return lines.length ? serializeChatReply(lines) : reply;
}

function markerAllowed(
  row: { keys: string[]; markers: RegExp },
  blob: string,
): boolean {
  return row.keys.some((key) => blob.includes(key.toLowerCase()));
}

/**
 * Drop lines that invent places/habits or claim Nour shares the learner's city.
 * No regeneration — log callers attach `invented_fact`.
 */
export function stripInventedPlaceClaims(
  reply: string,
  session: NourSession,
  opts?: { memoryTurn?: boolean },
): { text: string; markers: string[] } {
  if (!reply.trim()) return { text: reply, markers: [] };
  const blob = learnerPlaceBlob(session);
  const markers: string[] = [];
  const kept = parsePtReply(reply).filter((line) => {
    const plain = line.text;
    if (SELF_CITY_CLAIM.test(plain)) {
      const hit = plain.match(SELF_CITY_CLAIM)?.[0] ?? 'self_city';
      markers.push(hit);
      return false;
    }
    for (const row of DROP_CITY_ROWS) {
      if (!row.markers.test(plain)) continue;
      if (markerAllowed(row, blob)) continue;
      const hit = plain.match(row.markers)?.[0] ?? row.keys[0] ?? 'city';
      markers.push(hit);
      return false;
    }
    if (opts?.memoryTurn) {
      for (const row of HABIT_ROWS) {
        if (!row.markers.test(plain)) continue;
        if (markerAllowed(row, blob)) continue;
        const hit = plain.match(row.markers)?.[0] ?? row.keys[0] ?? 'habit';
        markers.push(hit);
        return false;
      }
    }
    return true;
  });
  if (!markers.length) return { text: reply, markers: [] };
  return {
    text: kept.length ? serializeChatReply(kept) : '',
    markers: [...new Set(markers)],
  };
}

export function isMemoryTurn(text: string): boolean {
  const trimmed = text.trim();
  return (
    /(فاكر|فاكرة|تفتكر)/.test(trimmed) ||
    /منين/.test(trimmed) ||
    /بعمل\s*إيه/.test(trimmed)
  );
}

export function hasQuestion(text: string): boolean {
  return /[?؟]/.test(text);
}

const TEACHING_PROMPT_RE =
  /\b(?:repete|diz|diz-me|tenta|escreve|fala|completa|escuta)\s*:|\bdiz\s+os\s+dois\b|\brepete\s+(?:de\s+novo|outra\s+vez|comigo)\b/i;

/** True when a reply already ends with a learner prompt (question or imperative repeat/say cue). */
export function hasTeachingPrompt(text: string): boolean {
  if (hasQuestion(text)) return true;
  const plain = text.replace(/<\/?pt>/gi, ' ');
  return TEACHING_PROMPT_RE.test(plain);
}

export {
  extractTranslationAr,
  insertBeforeTranslationLine,
  isArabicTranslationLine as isArabicMajorityLine,
} from './translationLine';

/** True when Nour's bubble already does the Quase / Repete correction. */
export function nourInlineCorrection(reply: string): boolean {
  const plain = reply.replace(/<[^>]+>/g, ' ');
  return (
    /\bquase\b/i.test(plain) &&
    /n[aã]o\s+é/i.test(plain) &&
    /\brepete\b/i.test(plain)
  );
}

export function nextLayerQuestion(
  session: NourSession,
  map: TopicMap,
): string | null {
  const layer = map.layers[session.layer_index] ?? map.layers[0];
  const asked = session.messages
    .filter((message) => message.role === 'assistant')
    .map((message) => nourQuestionText(message.text).toLowerCase());
  for (const question of layer?.questions ?? []) {
    const key = question.trim().toLowerCase();
    if (!asked.some((prior) => prior.includes(key) || key.includes(prior))) {
      return question;
    }
  }
  return layer?.questions[0] ?? null;
}

export function learnerPtShare(turns: string[]): number {
  if (!turns.length) return 0;
  const withPt = turns.filter((text) => /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text)).length;
  return withPt / turns.length;
}

export function loadSessionMap(topic: string): TopicMap {
  return loadTopicMap(topic);
}
