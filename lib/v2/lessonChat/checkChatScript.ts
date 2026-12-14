import type { ChatScript, ChatScriptLine, FillerType } from './types';

const OPEN_CLOSE_MAX = 18;
const DEFAULT_MAX = 12;
const MAX_FILL_RATIO = 0.6;

function egyptianWordCount(eg: string): number {
  // Strip Latin (Portuguese) tokens for the Egyptian length check.
  const cleaned = eg
    .replace(/[A-Za-zÀ-ÿ0-9'’.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(' ').filter(Boolean).length;
}

function extractLatinTokens(eg: string): string[] {
  const matches = eg.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’.-]*/g);
  return matches?.map((t) => t.toLowerCase()) ?? [];
}

function normalizeEg(eg: string): string {
  return eg.replace(/\s+/g, ' ').trim();
}

export type CheckChatScriptContext = {
  /** Transition keys in order. */
  transitionKeys: string[];
  /** Portuguese item forms already introduced before each transition. */
  introducedPtByKey: Record<string, string[]>;
  /** Arabic meaning of the next item (to detect meaning leaks). */
  nextMeaningByKey: Record<string, string | undefined>;
  /** Portuguese of the next item being introduced (always allowed). */
  nextPtByKey: Record<string, string | undefined>;
};

export type CheckChatScriptResult = {
  script: ChatScript;
  dropped: Array<{ key: string; reason: string; eg?: string }>;
};

/**
 * Apply §5.3 checks. Failing lines are dropped (transition → null).
 */
export function checkChatScript(
  raw: ChatScript,
  ctx: CheckChatScriptContext,
): CheckChatScriptResult {
  const dropped: CheckChatScriptResult['dropped'] = [];
  const out: ChatScript = {};
  const usedTexts = new Set<string>();
  let lastType: FillerType | null = null;

  const keys =
    ctx.transitionKeys.length > 0
      ? ctx.transitionKeys
      : Object.keys(raw);

  for (const key of keys) {
    const line = raw[key];
    if (!line || !line.eg?.trim()) {
      out[key] = null;
      continue;
    }

    const eg = normalizeEg(line.eg);
    const maxWords =
      line.type === 'open' || line.type === 'close'
        ? OPEN_CLOSE_MAX
        : DEFAULT_MAX;

    if (egyptianWordCount(eg) > maxWords) {
      dropped.push({ key, reason: 'too_long', eg });
      out[key] = null;
      continue;
    }

    if (usedTexts.has(eg)) {
      dropped.push({ key, reason: 'duplicate', eg });
      out[key] = null;
      continue;
    }

    if (lastType && line.type === lastType) {
      dropped.push({ key, reason: 'consecutive_same_type', eg });
      out[key] = null;
      continue;
    }

    const allowed = new Set(
      (ctx.introducedPtByKey[key] ?? [])
        .flatMap((t) => t.toLowerCase().split(/\s+/))
        .filter(Boolean),
    );
    const nextPt = ctx.nextPtByKey[key];
    if (nextPt) {
      for (const t of nextPt.toLowerCase().split(/\s+/)) {
        if (t) allowed.add(t);
      }
    }
    const latin = extractLatinTokens(eg);
    const badPt = latin.filter((t) => t.length > 1 && !allowed.has(t));
    // Allow short function words often in templates
    const ignore = new Set(['o', 'a', 'os', 'as', 'um', 'uma', 'de', 'e', 'por']);
    const leaked = badPt.filter((t) => !ignore.has(t));
    if (leaked.length) {
      dropped.push({
        key,
        reason: `pt_not_introduced:${leaked.join(',')}`,
        eg,
      });
      out[key] = null;
      continue;
    }

    const nextMeaning = ctx.nextMeaningByKey[key]?.trim();
    if (nextMeaning && nextMeaning.length >= 3 && eg.includes(nextMeaning)) {
      dropped.push({ key, reason: 'meaning_leak', eg });
      out[key] = null;
      continue;
    }

    const kept: ChatScriptLine = { ...line, eg };
    out[key] = kept;
    usedTexts.add(eg);
    lastType = line.type;
  }

  // Density: drop bridge then notice until ≤ 60% filled
  const filledKeys = keys.filter((k) => out[k]);
  const maxFill = Math.floor(keys.length * MAX_FILL_RATIO);
  if (filledKeys.length > maxFill) {
    const dropOrder = (type: FillerType) => {
      for (const k of [...filledKeys]) {
        if (filledKeys.length <= maxFill) break;
        const line = out[k];
        if (line?.type === type) {
          dropped.push({ key: k, reason: 'over_density', eg: line.eg });
          out[k] = null;
          const idx = filledKeys.indexOf(k);
          if (idx >= 0) filledKeys.splice(idx, 1);
        }
      }
    };
    dropOrder('bridge');
    dropOrder('notice');
  }

  return { script: out, dropped };
}

/** Build a dense raw script for tests (every transition filled). */
export function fillAllTransitions(
  keys: string[],
  type: FillerType,
  makeEg: (i: number, key: string) => string,
): ChatScript {
  const script: ChatScript = {};
  keys.forEach((key, i) => {
    script[key] = { type, eg: makeEg(i, key) };
  });
  return script;
}
