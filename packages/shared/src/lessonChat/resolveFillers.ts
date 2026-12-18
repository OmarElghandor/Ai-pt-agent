import { pickTemplate } from './templateBank';
import type { ChatScript, ChatScriptLine, FillerType } from './types';

export type ResolvedFiller = {
  type: FillerType;
  eg: string;
  audio_url?: string;
  why?: string;
  source: 'script' | 'template' | 'authored';
};

type ResolveOpts = {
  transitionKey: string;
  preferredType: FillerType;
  chatScript?: ChatScript | null | undefined;
  usedTexts: Set<string>;
  lastFillerType: FillerType | null;
  /** Slot for template rotation. */
  slot: number;
  /** When false, skip filling this transition (half-density target). */
  allowFiller: boolean;
};

/**
 * Resolve one filler for a transition: pack script → template bank.
 * Enforces no text repeat and no consecutive same type (drops if would violate).
 */
export function resolveFiller(opts: ResolveOpts): ResolvedFiller | null {
  if (!opts.allowFiller && !opts.chatScript?.[opts.transitionKey]) {
    return null;
  }

  const fromScript = opts.chatScript?.[opts.transitionKey];
  let candidate: ResolvedFiller | null = null;

  if (fromScript && fromScript.eg.trim()) {
    candidate = {
      type: fromScript.type,
      eg: fromScript.eg.trim(),
      audio_url: fromScript.audio_url,
      why: fromScript.why,
      source: 'script',
    };
  } else if (opts.allowFiller) {
    const eg = pickTemplate(opts.preferredType, opts.usedTexts, opts.slot);
    if (eg) {
      candidate = {
        type: opts.preferredType,
        eg,
        source: 'template',
      };
    }
  }

  if (!candidate) return null;
  if (opts.usedTexts.has(candidate.eg)) return null;
  if (opts.lastFillerType && candidate.type === opts.lastFillerType) return null;

  opts.usedTexts.add(candidate.eg);
  return candidate;
}

/** Merge authored why from script line onto a turn. */
export function whyFromScript(
  chatScript: ChatScript | null | undefined,
  transitionKey: string,
): string | undefined {
  const line = chatScript?.[transitionKey];
  return line?.why?.trim() || undefined;
}

export function lineFromScript(
  chatScript: ChatScript | null | undefined,
  key: string,
): ChatScriptLine | null {
  const line = chatScript?.[key];
  if (!line || !line.eg.trim()) return null;
  return line;
}
