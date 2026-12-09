/**
 * Client-safe word diff for highlight UIs.
 * Kept free of node:fs / grader so review + chat client bundles stay browser-safe.
 */

/** Case + punct ignored; accents kept. */
export function normalizeExactLessonAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type AlignOp =
  | { kind: 'eq'; from: string; to: string }
  | { kind: 'sub'; from: string; to: string }
  | { kind: 'ins'; from: string; to: string }
  | { kind: 'del'; from: string; to: string };

/**
 * LCS-based token alignment so only real substitutions/insertions highlight
 * (avoids marking the whole sentence when lengths differ).
 */
function alignTokens(a: string[], b: string[]): AlignOp[] {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill(0),
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i]![j] = dp[i - 1]![j - 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
      }
    }
  }
  const ops: AlignOp[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      ops.push({ kind: 'eq', from: a[i - 1]!, to: b[j - 1]! });
      i -= 1;
      j -= 1;
    } else if (j > 0 && (i === 0 || dp[i]![j - 1]! >= dp[i - 1]![j]!)) {
      ops.push({ kind: 'ins', from: '', to: b[j - 1]! });
      j -= 1;
    } else if (i > 0) {
      ops.push({ kind: 'del', from: a[i - 1]!, to: '' });
      i -= 1;
    }
  }
  ops.reverse();
  // Merge adjacent del+ins into sub
  const merged: AlignOp[] = [];
  for (let k = 0; k < ops.length; k++) {
    const cur = ops[k]!;
    const next = ops[k + 1];
    if (cur.kind === 'del' && next?.kind === 'ins') {
      merged.push({ kind: 'sub', from: cur.from, to: next.to });
      k += 1;
    } else if (cur.kind === 'ins' && next?.kind === 'del') {
      merged.push({ kind: 'sub', from: next.from, to: cur.to });
      k += 1;
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

/** Position-aligned word diffs for «قولها تاني» / correct_fixed highlights. */
export function diffWordsForHighlight(
  learnerText: string,
  targetTl: string,
): Array<{ from: string; to: string }> {
  const learnerWords = normalizeExactLessonAnswer(learnerText)
    .split(/\s+/)
    .filter(Boolean);
  const targetWords = normalizeExactLessonAnswer(targetTl)
    .split(/\s+/)
    .filter(Boolean);
  const ops = alignTokens(learnerWords, targetWords);
  const changes: Array<{ from: string; to: string }> = [];
  for (const op of ops) {
    if (op.kind === 'eq' || op.kind === 'del') continue;
    // insert or substitute in the target
    if (!op.to) continue;
    changes.push({ from: op.from || '…', to: op.to });
  }
  return changes;
}
