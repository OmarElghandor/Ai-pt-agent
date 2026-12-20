import { extractPtOnly } from '@/lib/v2/chat/parsePtSpans';
import { isMostlyArabicScript } from '@/lib/v2/chat/teachRequest';
import { normalizeAr } from '@/lib/v2/convo/sideChannel/normalizeAr';
import { normalizeTopicTl, type TopicMap } from './topicMap';
import type {
  BlockPlan,
  SessionEvent,
  SessionMessage,
  WordFact,
} from './types';

export function wordForms(tl: string): string[] {
  return tl
    .split('/')
    .map((part) => normalizeTopicTl(part))
    .filter(Boolean);
}

export function textContainsWord(text: string, tl: string): boolean {
  const hay = normalizeTopicTl(text);
  return wordForms(tl).some((form) => {
    if (!form) return false;
    if (form.includes(' ')) return hay.includes(form);
    return new RegExp(
      `(^|[^\\p{L}\\p{N}_])${form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[^\\p{L}\\p{N}_]|$)`,
      'u',
    ).test(hay);
  });
}

export function initialWordFacts(map: TopicMap): WordFact[] {
  return map.layers.flatMap((layer) =>
    layer.words.map((word) => ({
      tl: word.tl,
      heard: 0,
      used: 0,
      struggled: false,
      recalled: false,
      shown: false,
    })),
  );
}

export function ensureWordFact(facts: WordFact[], tl: string): WordFact[] {
  if (facts.some((fact) => normalizeTopicTl(fact.tl) === normalizeTopicTl(tl))) {
    return facts;
  }
  return [
    ...facts,
    {
      tl,
      heard: 0,
      used: 0,
      struggled: false,
      recalled: false,
      shown: false,
    },
  ];
}

export function noteHeard(facts: WordFact[], nourText: string): WordFact[] {
  const pt = extractPtOnly(nourText) || nourText;
  return facts.map((fact) =>
    textContainsWord(pt, fact.tl) ? { ...fact, heard: fact.heard + 1 } : fact,
  );
}

export function noteUsed(
  facts: WordFact[],
  learnerText: string,
  recall: string[],
  nourSaidRecallSinceArm: Set<string>,
): WordFact[] {
  return facts.map((fact) => {
    if (!textContainsWord(learnerText, fact.tl)) return fact;
    const recalled =
      fact.recalled ||
      (recall.some(
        (word) => normalizeTopicTl(word) === normalizeTopicTl(fact.tl),
      ) &&
        !nourSaidRecallSinceArm.has(normalizeTopicTl(fact.tl)));
    return { ...fact, used: fact.used + 1, recalled };
  });
}

const ARTICLE_RE =
  /^(o|a|os|as|um|uma|uns|umas|do|da|dos|das|ao|aos|à|às|no|na|nos|nas|pelo|pela|pelos|pelas)$/;

function tokensOf(text: string): string[] {
  return normalizeTopicTl(text)
    .split(/\s+/)
    .filter(Boolean);
}

function lemmaParts(form: string): string[] {
  const parts = form.split(/\s+/).filter(Boolean);
  if (parts.length > 1 && ARTICLE_RE.test(parts[0]!)) return parts.slice(1);
  return parts;
}

function wordSpans(text: string, tl: string): string[] {
  const tokens = tokensOf(text);
  const spans: string[] = [];
  for (const form of wordForms(tl)) {
    const parts = lemmaParts(form);
    if (!parts.length) continue;
    for (let i = 0; i <= tokens.length - parts.length; i += 1) {
      const slice = tokens.slice(i, i + parts.length);
      if (slice.join(' ') !== parts.join(' ')) continue;
      const prev = i > 0 ? tokens[i - 1]! : '';
      const article = ARTICLE_RE.test(prev) ? prev : '';
      spans.push(`${article} ${slice.join(' ')}`.trim());
    }
  }
  return spans;
}

function spanChanged(learnerText: string, correctedTl: string, tl: string): boolean {
  const before = wordSpans(learnerText, tl);
  const after = wordSpans(correctedTl, tl);
  if (before.length === 0 && after.length === 0) return false;
  // The word is struggled only when its own tokens or the article/contraction
  // attached to it changed. A preposition elsewhere in the sentence does not count.
  if (before.length !== after.length) return before.length > 0 || after.length > 0;
  const left = [...before].sort();
  const right = [...after].sort();
  return left.some((span, index) => span !== right[index]);
}

export function noteStruggled(
  facts: WordFact[],
  learnerText: string,
  correctedTl: string | null | undefined,
): WordFact[] {
  if (!correctedTl?.trim()) return facts;
  if (normalizeTopicTl(learnerText) === normalizeTopicTl(correctedTl)) {
    return facts;
  }
  return facts.map((fact) =>
    spanChanged(learnerText, correctedTl, fact.tl)
      ? { ...fact, struggled: true }
      : fact,
  );
}

export function detectEvents(
  learnerText: string,
  turn: number,
): SessionEvent[] {
  const events: SessionEvent[] = [];
  const folded = normalizeAr(learnerText);
  if (/مش\s+فاهم/.test(folded)) {
    events.push({ kind: 'not_understood', turn, text: learnerText });
  }
  const latin = /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(learnerText);
  if (isMostlyArabicScript(learnerText) && !latin) {
    events.push({ kind: 'arabic_only', turn, text: learnerText });
  }
  if (
    /موضوع\s+تاني|حاجه\s+تانيه|حاجة\s+تانية|نتكلم\s+عن|vamos\s+falar\s+de|outro\s+assunto/i.test(
      folded + ' ' + learnerText,
    )
  ) {
    events.push({ kind: 'topic_change', turn, text: learnerText });
  }
  return events;
}

export function isClosePhrase(text: string): boolean {
  const folded = normalizeAr(text);
  return /(?:^|\s)(خلاص|كفايه|كفاية)(?:\s|$)/.test(folded);
}

export function learnerTurnCount(messages: SessionMessage[]): number {
  return messages.filter((message) => message.role === 'user').length;
}

export function wordsStillToIntroduce(
  plan: BlockPlan,
  facts: WordFact[],
): string[] {
  return plan.introduce
    .filter((word) => {
      const fact = facts.find(
        (row) => normalizeTopicTl(row.tl) === normalizeTopicTl(word.tl),
      );
      return !fact?.shown;
    })
    .map((word) => word.tl);
}
