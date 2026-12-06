import coreItems from '@/content/v2/plan/pt-PT.core-items.json';
import { functionWordSets } from '@/lib/v2/generation/lesson/functionWords';

const CAST_NAMES = [
  'manuel',
  'tiago',
  'ines',
  'inês',
  'carlos',
  'graça',
  'graca',
  'dona',
  'omar',
  'rita',
  'caixa',
  'joão',
  'joao',
  'funcionario',
  'supermercado',
];

const EXTRA_KNOWN = [
  'sim',
  'nao',
  'não',
  'e',
  'o',
  'a',
  'os',
  'as',
  'um',
  'uma',
  'uns',
  'umas',
  'de',
  'do',
  'da',
  'dos',
  'das',
  'em',
  'no',
  'na',
  'nos',
  'nas',
  'por',
  'para',
  'com',
  'sem',
  'se',
  'faz',
  'favor',
  'obrigado',
  'obrigada',
  'todos',
  'senhor',
  'senhora',
  'tu',
  'eu',
  'voce',
  'você',
  'mais',
  'alguma',
  'coisa',
  'isto',
  'so',
  'só',
  'ja',
  'já',
  'volto',
  'voltar',
  'ate',
  'até',
  'amanha',
  'amanhã',
  'adeus',
  'tchau',
  'ola',
  'olá',
  'bom',
  'boa',
  'dia',
  'tarde',
  'noite',
  'tudo',
  'bem',
  'estou',
  'esta',
  'está',
  'como',
  'chama',
  'chamo',
  'me',
  'muito',
  'prazer',
  'igualmente',
  'queria',
  'cafe',
  'café',
  'galao',
  'galão',
  'cha',
  'chá',
  'agua',
  'água',
  'leite',
  'pastel',
  'nata',
  'conta',
  'novo',
  'nova',
  'aqui',
  'primeiro',
  'sou',
  'meu',
  'minha',
];

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function tokensFromSurface(tl: string): string[] {
  return fold(tl)
    .split(/\s+/)
    .filter((t) => t.length > 0 && !/^\d+$/.test(t));
}

type CoreDay = {
  day: number;
  core_items?: Array<{
    id: string;
    tl?: string;
    eg?: string;
    tl_f?: string;
    role?: string;
    replies_to?: string;
    variant_group?: string;
    priority?: string;
    forms?: unknown;
  }>;
  real_world?: Array<{
    id?: string;
    tl?: string;
    eg?: string;
  }>;
};

/**
 * Known Portuguese tokens for a window (newest day = max of window_days).
 */
export function knownTokensForWindow(windowDays: number[]): Set<string> {
  const maxDay = Math.max(0, ...windowDays);
  const known = new Set<string>([
    ...CAST_NAMES,
    ...EXTRA_KNOWN,
    ...[...functionWordSets('pt-PT').tokens],
  ]);
  const days = (coreItems as { days: CoreDay[] }).days ?? [];
  for (const d of days) {
    if (d.day > maxDay) continue;
    for (const it of d.core_items ?? []) {
      if (it.tl) for (const t of tokensFromSurface(it.tl)) known.add(t);
      if (it.tl) {
        const stripped = it.tl.replace(/^(o|a|os|as|um|uma)\s+/i, '');
        for (const t of tokensFromSurface(stripped)) known.add(t);
      }
    }
    for (const rw of d.real_world ?? []) {
      if (rw.tl) for (const t of tokensFromSurface(rw.tl)) known.add(t);
    }
  }
  return known;
}

export function coreItemsByDay(maxDay: number): NonNullable<CoreDay['core_items']> {
  const days = (coreItems as { days: CoreDay[] }).days ?? [];
  const out: NonNullable<CoreDay['core_items']> = [];
  for (const d of days) {
    if (d.day > maxDay) continue;
    out.push(...(d.core_items ?? []).map((it) => ({ ...it })));
  }
  return out;
}

/** Item introduced on a specific day (core or real_world). */
export type WindowPackItem = {
  id: string;
  day: number;
  tl?: string;
  eg?: string;
  tl_f?: string;
  role?: string;
  replies_to?: string;
  variant_group?: string;
  priority?: string;
  source: 'core' | 'real_world';
  /** True when the item's day is older than the window (allowed as recycle only). */
  recycle: boolean;
};

/**
 * Items for the pack-builder prompt: window-day core + real_world (primary),
 * plus older-day items marked `recycle: true`.
 */
export function windowItemsForPackBuild(
  windowDays: number[],
): WindowPackItem[] {
  const windowSet = new Set(windowDays);
  const maxDay = Math.max(0, ...windowDays);
  const days = (coreItems as { days: CoreDay[] }).days ?? [];
  const out: WindowPackItem[] = [];

  for (const d of days) {
    if (d.day > maxDay) continue;
    const recycle = !windowSet.has(d.day);
    for (const it of d.core_items ?? []) {
      out.push({
        id: it.id,
        day: d.day,
        tl: it.tl,
        eg: it.eg,
        tl_f: it.tl_f,
        role: it.role,
        replies_to: it.replies_to,
        variant_group: it.variant_group,
        priority: it.priority,
        source: 'core',
        recycle,
      });
    }
    for (const rw of d.real_world ?? []) {
      const id = rw.id || `rw.day${d.day}.${fold(rw.tl ?? '').replace(/\s+/g, '_')}`;
      out.push({
        id,
        day: d.day,
        tl: rw.tl,
        eg: rw.eg,
        source: 'real_world',
        recycle,
      });
    }
  }
  return out;
}

/** Log helper: item ids sent to the model for a window. */
export function logWindowItemIds(windowDays: number[]): string[] {
  const items = windowItemsForPackBuild(windowDays);
  const primary = items.filter((i) => !i.recycle).map((i) => i.id);
  const recycle = items.filter((i) => i.recycle).map((i) => i.id);
  console.info(
    `[convo-review:input] window=[${windowDays.join(',')}] primary=${primary.length} recycle=${recycle.length}`,
  );
  console.info(`[convo-review:input] primary_ids=${primary.join(',')}`);
  console.info(`[convo-review:input] recycle_ids=${recycle.join(',')}`);
  return [...primary, ...recycle];
}

export function tokenizePt(text: string): string[] {
  return tokensFromSurface(text);
}

/** Strip slots / name placeholders before lexicon checks. */
export function stripPlaceholders(tl: string): string {
  return tl
    .replace(/\{[^}]+\}/g, ' ')
    .replace(/\bum\/uma\b/gi, 'um')
    .replace(/\bUm\/Uma\b/g, 'Um');
}

export function itemDayById(
  windowDays: number[],
): Map<string, { day: number; recycle: boolean; eg?: string; replies_to?: string; role?: string; priority?: string; tl?: string }> {
  const map = new Map<
    string,
    {
      day: number;
      recycle: boolean;
      eg?: string;
      replies_to?: string;
      role?: string;
      priority?: string;
      tl?: string;
    }
  >();
  for (const it of windowItemsForPackBuild(windowDays)) {
    map.set(it.id, {
      day: it.day,
      recycle: it.recycle,
      eg: it.eg,
      replies_to: it.replies_to,
      role: it.role,
      priority: it.priority,
      tl: it.tl,
    });
  }
  return map;
}
