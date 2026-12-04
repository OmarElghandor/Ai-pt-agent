import {
  createIncrementalPtParser,
  parsePtReply,
  type ChatLine,
} from '@/lib/v2/chat/parsePtSpans';
import { translatePtToAr } from '@/lib/v2/chat/translate';
import type { ChatStreamEvent } from '@/lib/v2/chat/types';

type Emit = (event: ChatStreamEvent) => void;

/** Dedup key matching translate cache intent (tl + optional context). */
function meaningKey(tl: string, context: string): string {
  const t = tl.trim().toLowerCase();
  const c = context.trim().toLowerCase();
  return c && c !== t ? `${t}||${c}` : t;
}

function collectPtTargets(
  line: ChatLine,
): Array<{ tl: string; context: string }> {
  const context = line.text.trim();
  const out: Array<{ tl: string; context: string }> = [];
  const seen = new Set<string>();

  for (const span of line.spans) {
    if (span.kind !== 'pt') continue;
    const tl = span.text.trim();
    if (!tl) continue;
    const k = meaningKey(tl, context);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ tl, context });
  }

  // Full PT line as its own key when the whole line is Portuguese
  // (tap-on-line uses line.text; may equal a single span).
  if (line.kind === 'pt' && context) {
    const k = meaningKey(context, context);
    if (!seen.has(k)) {
      seen.add(k);
      out.push({ tl: context, context });
    }
  }

  return out;
}

/**
 * Turn-scoped helper: as PT lines finish, fire translatePtToAr in parallel
 * and emit `{ type: 'meaning' }` without blocking the text stream.
 */
export function createMeaningStreamer(emit: Emit): {
  /** Feed a raw delta chunk (after emitting delta). */
  onDelta: (chunk: string) => void;
  /** Enqueue meanings for a finished reply (post-filter / guided). */
  enqueueReply: (reply: string) => void;
  /** Wait for all in-flight translates before `done`. */
  flush: () => Promise<void>;
  /** Stop emitting (stream closed / error). */
  stop: () => void;
} {
  const parser = createIncrementalPtParser();
  const started = new Set<string>();
  const pending: Promise<void>[] = [];
  let stopped = false;

  function enqueueLine(line: ChatLine) {
    if (stopped) return;
    for (const { tl, context } of collectPtTargets(line)) {
      const key = meaningKey(tl, context);
      if (started.has(key)) continue;
      started.add(key);
      const p = translatePtToAr(tl, { context })
        .then((ar) => {
          if (stopped) return;
          const trimmed = ar.trim();
          if (!trimmed) return;
          emit({ type: 'meaning', tl, ar: trimmed });
        })
        .catch(() => undefined);
      pending.push(p);
    }
  }

  return {
    onDelta(chunk: string) {
      if (stopped || !chunk) return;
      for (const line of parser.push(chunk)) {
        enqueueLine(line);
      }
    },
    enqueueReply(reply: string) {
      if (stopped || !reply.trim()) return;
      // Flush any held partial from the live stream, then parse final text.
      for (const line of parser.flush()) {
        enqueueLine(line);
      }
      for (const line of parsePtReply(reply)) {
        enqueueLine(line);
      }
    },
    async flush() {
      await Promise.allSettled(pending);
    },
    stop() {
      stopped = true;
    },
  };
}
