import type { ConvoBeat, ConvoPack } from './types';

/** §9-style markdown tables for a pack, optional critic column. */
export function formatPackAsTables(
  pack: ConvoPack,
  opts?: {
    criticByBeat?: Record<string, { ok: boolean; reason: string }>;
  },
): string {
  const critic = opts?.criticByBeat;
  const beatsById = new Map(pack.beats.map((b) => [b.id, b]));
  const lines: string[] = [
    `# Pack · window [${pack.window_days.join(', ')}] · \`${pack.window_key}\``,
    '',
    `Status: **${pack.status}** · version ${pack.version} · ${pack.beats.length} beats · ${pack.scenes.length} scenes`,
    '',
  ];

  for (const scene of pack.scenes) {
    lines.push(`## Scene · ${scene.title_eg}`);
    lines.push('');
    if (critic) {
      lines.push(
        '| beat | kind | narration_eg | line | accepted | hint | covers | requires | critic |',
      );
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    } else {
      lines.push(
        '| beat | kind | narration_eg | line | accepted | hint | covers | requires |',
      );
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    }
    for (const beat of pack.beats.filter((b) => b.scene === scene.id)) {
      const narration = beat.narration_eg?.trim() || '—';
      const line = beat.line_tl
        ? `**${beat.speaker ?? '?'}:** ${beat.line_tl}`
        : '—';
      const accepted = beat.accepted.map((a) => a.tl).join(' · ') || '—';
      const covers = beat.targets
        .map((t) => t.item_id || t.pattern_id)
        .filter(Boolean)
        .join(', ');
      const req = formatRequires(beat);
      const row = `| ${beat.id} | ${beat.kind} | ${escapeCell(narration)} | ${escapeCell(line)} | ${escapeCell(accepted)} | ${escapeCell(beat.hint_eg)} | ${escapeCell(covers || '—')} | ${escapeCell(req)} |`;
      if (critic) {
        const c = critic[beat.id];
        const cell = c
          ? c.ok
            ? 'ok'
            : `fail: ${escapeCell(c.reason)}`
          : '—';
        lines.push(`${row} ${cell} |`);
      } else {
        lines.push(row);
      }
    }
    lines.push('');
  }

  if (pack.comebacks && Object.keys(pack.comebacks).length) {
    lines.push('## Comebacks');
    lines.push('');
    let any = false;
    for (const [item, beatId] of Object.entries(pack.comebacks)) {
      const beat = beatsById.get(beatId);
      if (!beat || beat.kind !== 'comeback') continue;
      lines.push(`- \`${item}\` → \`${beatId}\``);
      any = true;
    }
    if (!any) {
      lines.push(
        '- (none — map entries must point at `kind: comeback` beats)',
      );
    }
    lines.push('');
  }

  if (pack.warnings?.length) {
    lines.push('## Warnings');
    for (const w of pack.warnings) lines.push(`- ${w}`);
    lines.push('');
  }

  return lines.join('\n');
}

function formatRequires(beat: ConvoBeat): string {
  const req = beat.requires;
  if (!req) return '—';
  const parts: string[] = [];
  if (req.slot && req.slot_in?.length) {
    parts.push(`${req.slot}∈${req.slot_in.join(',')}`);
  } else if (req.slot_in?.length) {
    parts.push(`∈${req.slot_in.join(',')}`);
  }
  if (req.previous_includes) parts.push(`prev⊃${req.previous_includes}`);
  if (req.previous_missing) parts.push(`prev∌${req.previous_missing}`);
  return parts.join('; ') || '—';
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}
