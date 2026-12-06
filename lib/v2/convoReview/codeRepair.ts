/**
 * Mechanical-only post-repair (21 §7.2).
 * May: literal learner name → {name}, trim whitespace/punctuation,
 * drop accepted variants beyond 5.
 * Must never write or rewrite a line, beat, narration, hint, or answer text.
 */
import type { ConvoPack } from './types';
import { validateConvoReviewPack } from './validatePack';

const LITERAL_NAME_RE =
  /\b(?:Omar|Maria|Ahmed|João|Joao|Ana|Pedro|Sara|Mohamed|Fatima)\b/g;

function mechanicalTl(tl: string): { tl: string; changed: boolean } {
  let next = tl.replace(LITERAL_NAME_RE, '{name}');
  next = next.replace(/Chamo-me\s+(?!\{name\})[A-Za-zÀ-ú]+/gi, 'Chamo-me {name}');
  // Whitespace / trailing punctuation cleanup only
  const trimmed = next.replace(/\s+/g, ' ').trim();
  return { tl: trimmed, changed: trimmed !== tl };
}

/**
 * Apply mechanical fixes only. Never invents content.
 */
export function codeRepairConvoPack(pack: ConvoPack): {
  pack: ConvoPack;
  ok: boolean;
  notes: string[];
} {
  const notes: string[] = [];

  const beats = pack.beats.map((b) => {
    const next = {
      ...b,
      accepted: [...(b.accepted ?? [])],
      accepted_f: b.accepted_f ? [...b.accepted_f] : undefined,
    };

    if (next.accepted.length > 5) {
      next.accepted = next.accepted.slice(0, 5);
      notes.push(`trimmed accepted on ${b.id}`);
    }
    if (next.accepted_f && next.accepted_f.length > 5) {
      next.accepted_f = next.accepted_f.slice(0, 5);
      notes.push(`trimmed accepted_f on ${b.id}`);
    }

    next.accepted = next.accepted.map((a) => {
      const { tl, changed } = mechanicalTl(a.tl);
      if (changed) notes.push(`mechanical accepted on ${b.id}`);
      return { ...a, tl };
    });
    if (next.accepted_f) {
      next.accepted_f = next.accepted_f.map((a) => {
        const { tl, changed } = mechanicalTl(a.tl);
        if (changed) notes.push(`mechanical accepted_f on ${b.id}`);
        return { ...a, tl };
      });
    }

    if (next.line_tl) {
      const { tl, changed } = mechanicalTl(next.line_tl);
      if (changed) {
        next.line_tl = tl;
        notes.push(`mechanical line_tl on ${b.id}`);
      }
    }
    if (next.next_line) {
      const { tl, changed } = mechanicalTl(next.next_line);
      if (changed) {
        next.next_line = tl;
        notes.push(`mechanical next_line on ${b.id}`);
      }
    }

    return next;
  });

  const repaired: ConvoPack = {
    ...pack,
    beats,
    status: 'draft',
  };

  const v = validateConvoReviewPack(repaired);
  return {
    pack: {
      ...repaired,
      status: v.ok ? 'ready' : 'flagged',
      warnings: [
        ...notes,
        ...v.fatals.map((f) => `${f.code}: ${f.message}`),
        ...v.warnings.map((w) => w.message),
      ],
    },
    ok: v.ok,
    notes,
  };
}
