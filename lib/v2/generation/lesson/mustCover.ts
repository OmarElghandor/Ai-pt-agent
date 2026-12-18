import type { CoreItem } from './coreItems';

export type MustCoverEntry = {
  id: string;
  kind: 'phrase' | 'pattern' | 'word' | 'verb' | 'set' | string;
  tl: string;
  /** Set when this id belongs to a variant_group (spec picked this member). */
  variant_group?: string;
};

/**
 * MUST_COVER = day-spec `story.must_cover` exactly, resolved to tl.
 * When a must_cover id is in a variant_group, that id is used (no clock pick).
 */
export function buildMustCover(opts: {
  mustCoverIds: string[];
  coreItems: CoreItem[];
  /** Optional bank / known rows for tl fallback. */
  byId?: Map<string, { tl?: string; kind?: string; type?: string }>;
}): MustCoverEntry[] {
  const byCore = new Map(opts.coreItems.map((c) => [c.id, c]));
  const out: MustCoverEntry[] = [];
  const seen = new Set<string>();

  for (const id of opts.mustCoverIds) {
    if (!id?.trim() || seen.has(id)) continue;
    seen.add(id);
    const core = byCore.get(id);
    const alt = opts.byId?.get(id);
    const tl = (core?.tl ?? alt?.tl ?? id).trim() || id;
    const kind =
      core?.kind ??
      alt?.kind ??
      (typeof alt?.type === 'string' ? alt.type : undefined) ??
      (id.startsWith('pattern.')
        ? 'pattern'
        : id.startsWith('phrase.')
          ? 'phrase'
          : id.startsWith('word.')
            ? 'word'
            : id.startsWith('verb.')
              ? 'verb'
              : 'item');
    const entry: MustCoverEntry = { id, kind, tl };
    if (core?.variant_group) entry.variant_group = core.variant_group;
    out.push(entry);
  }

  return out;
}

export function formatMustCoverBlock(entries: MustCoverEntry[]): string {
  if (!entries.length) return '(none)';
  return entries
    .map((e) =>
      e.variant_group
        ? `${e.id} (${e.kind}, ${e.variant_group}): ${e.tl}`
        : `${e.id} (${e.kind}): ${e.tl}`,
    )
    .join('\n');
}
