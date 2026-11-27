import { firstWords } from '@/lib/v2/convo/scenes/opener';

/** Stock tutor openers banned as whole-line starts (case-insensitive). */
export const BANNED_STOCK_OPENERS = [
  'muito bem',
  'otimo',
  'ótimo',
  'excelente',
  'muito bem! agora',
  'otimo! vamos',
  'ótimo! vamos',
  'perfeito! agora',
  'claro! agora',
];

const PRAISE_RE =
  /\b(muito bem|ótimo|otimo|excelente|perfeito|bom trabalho|muito bem feito)\b/i;

export type HumanFeelIssue =
  | 'repeated_opener'
  | 'stock_opener'
  | 'praise_too_soon';

export type HumanFeelCheck = {
  ok: boolean;
  issue?: HumanFeelIssue;
  detail?: string;
};

function normalizeOpenerKey(text: string): string {
  return firstWords(text, 3).join(' ');
}

function startsWithBanned(text: string): string | null {
  const lower = text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  for (const ban of BANNED_STOCK_OPENERS) {
    const b = ban
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (lower.startsWith(b)) return ban;
  }
  return null;
}

/**
 * Anti-robot checks on free-talk PT output (v5 §3.6).
 * - first 3 words ≠ any of last 3 character replies
 * - banned stock openers
 * - praise at most every other reply
 */
export function checkHumanFeel(opts: {
  replyPt: string;
  lastCharacterReplies: string[];
  /** True if the previous character reply already contained praise. */
  prevHadPraise?: boolean;
}): HumanFeelCheck {
  const reply = opts.replyPt.trim();
  if (!reply) return { ok: true };

  const opener = normalizeOpenerKey(reply);
  if (opener) {
    for (const prev of opts.lastCharacterReplies.slice(-3)) {
      if (normalizeOpenerKey(prev) === opener) {
        return {
          ok: false,
          issue: 'repeated_opener',
          detail: `opener repeats: ${opener}`,
        };
      }
    }
  }

  const banned = startsWithBanned(reply);
  if (banned) {
    return {
      ok: false,
      issue: 'stock_opener',
      detail: `stock opener: ${banned}`,
    };
  }

  if (opts.prevHadPraise && PRAISE_RE.test(reply)) {
    return {
      ok: false,
      issue: 'praise_too_soon',
      detail: 'praise on consecutive replies',
    };
  }

  return { ok: true };
}

export function replyHasPraise(text: string): boolean {
  return PRAISE_RE.test(text);
}

/**
 * Strip a leading stock / repeated opener (first sentence fragment).
 * Keeps the rest of the reply.
 */
export function stripOffendingOpener(replyPt: string): string {
  const reply = replyPt.trim();
  if (!reply) return reply;

  // Drop first clause up to ! or . if it looks like stock praise.
  const banned = startsWithBanned(reply);
  if (banned) {
    const rest = reply
      .replace(/^[\s\S]*?[!.…]\s*/u, '')
      .trim();
    if (rest && rest !== reply) return rest;
    // Fall back: drop first 2–3 words.
    const toks = reply.split(/\s+/);
    return toks.slice(Math.min(3, toks.length)).join(' ').trim() || reply;
  }

  // Repeated opener: drop first 3 words.
  const toks = reply.split(/\s+/).filter(Boolean);
  if (toks.length > 3) {
    return toks.slice(3).join(' ').replace(/^[,.;:!?\u2026]+\s*/u, '').trim();
  }
  return reply;
}

export type ApplyHumanFeelResult = {
  text: string;
  regenerated: boolean;
  stripped: boolean;
  issue?: HumanFeelIssue;
};

/**
 * One regen naming the problem, else strip the opener.
 */
export async function applyHumanFeel(opts: {
  replyPt: string;
  lastCharacterReplies: string[];
  prevHadPraise?: boolean;
  regenerate: (reason: string) => Promise<string>;
}): Promise<ApplyHumanFeelResult> {
  const first = checkHumanFeel({
    replyPt: opts.replyPt,
    lastCharacterReplies: opts.lastCharacterReplies,
    prevHadPraise: opts.prevHadPraise,
  });
  if (first.ok) {
    return { text: opts.replyPt.trim(), regenerated: false, stripped: false };
  }

  const reason =
    first.issue === 'repeated_opener'
      ? 'do not start with the same first 3 words as a recent reply'
      : first.issue === 'stock_opener'
        ? 'do not open with stock tutor praise (Muito bem / Ótimo / Excelente)'
        : 'skip praise this turn — last reply already praised';

  const regenText = (await opts.regenerate(reason)).trim();
  const second = checkHumanFeel({
    replyPt: regenText,
    lastCharacterReplies: opts.lastCharacterReplies,
    prevHadPraise: opts.prevHadPraise,
  });
  if (second.ok && regenText) {
    return {
      text: regenText,
      regenerated: true,
      stripped: false,
      issue: first.issue,
    };
  }

  const stripped = stripOffendingOpener(regenText || opts.replyPt);
  return {
    text: stripped || opts.replyPt.trim(),
    regenerated: true,
    stripped: true,
    issue: first.issue,
  };
}
