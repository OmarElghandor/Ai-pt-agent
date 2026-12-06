/**
 * Fixed cast roles for conversation-review packs (21 §7.2).
 * Main cast keep one job; supermarket/shop use extras.
 */

export type CastPlace = 'cafe' | 'office' | 'street' | 'home' | 'supermarket' | 'other';

/** Speakers allowed as staff in supermarket / shop scenes. */
export const SUPERMARKET_STAFF = new Set([
  'caixa',
  'funcionario_supermercado',
  'rita',
]);

/** Fixed roles for the recurring cast. */
export const FIXED_CAST_ROLES: Record<
  string,
  { role: string; places: CastPlace[] }
> = {
  manuel: { role: 'café owner', places: ['cafe'] },
  ines: { role: 'colleague', places: ['office', 'cafe', 'street'] },
  tiago: { role: 'colleague', places: ['office', 'cafe', 'street'] },
  carlos: { role: 'manager', places: ['office'] },
  dona_graca: { role: 'neighbour', places: ['home', 'street', 'cafe'] },
  graca: { role: 'neighbour', places: ['home', 'street', 'cafe'] },
  caixa: { role: 'cashier', places: ['supermarket'] },
  funcionario_supermercado: {
    role: 'supermarket staff',
    places: ['supermarket'],
  },
  rita: { role: 'clerk', places: ['supermarket', 'office'] },
};

const SUPERMARKET_RE =
  /سوبر|سوبرماركت|supermarket|كاشير|الخضار|الفاكهة|المحل|السوق|fruit|till|checkout|caixa/iu;
const CAFE_RE = /كافيه|cafe|café|مانويل.*كاف|فطار|فاترينة/iu;
const OFFICE_RE = /مكتب|شغل|أسانسير|اجتماع|office|elevator|کارلوس|كارلوس/iu;
const HOME_RE = /بيت|عمارة|سلم|جار|بالليل|home|stairs|neighbour/iu;
const STREET_RE = /شارع|طريق|street|خارج/iu;

export function inferScenePlace(scene: {
  title_eg?: string;
  place_eg?: string;
  time_eg?: string;
}): CastPlace {
  const hay = [scene.title_eg, scene.place_eg, scene.time_eg]
    .filter(Boolean)
    .join(' ');
  if (SUPERMARKET_RE.test(hay)) return 'supermarket';
  if (CAFE_RE.test(hay)) return 'cafe';
  if (OFFICE_RE.test(hay)) return 'office';
  if (HOME_RE.test(hay)) return 'home';
  if (STREET_RE.test(hay)) return 'street';
  return 'other';
}

export function normalizeSpeakerId(speaker: string): string {
  const s = speaker.trim().toLowerCase();
  if (s === 'dona_graça' || s === 'graça') return 'dona_graca';
  if (s === 'graca') return 'dona_graca';
  if (s === 'inês') return 'ines';
  return s;
}

/**
 * Returns an error message when the speaker is outside their fixed role
 * for this scene place, or null when OK.
 */
export function castRoleViolation(
  speaker: string | undefined,
  place: CastPlace,
): string | null {
  if (!speaker) return null;
  const id = normalizeSpeakerId(speaker);
  if (place === 'supermarket') {
    if (SUPERMARKET_STAFF.has(id)) return null;
    if (id === 'dona_graca' || id === 'graca') return null; // neighbour shopping
    // Main cast working the till / fruit stand is fatal
    if (id === 'manuel' || id === 'ines' || id === 'tiago' || id === 'carlos') {
      return `${id} cannot work in the supermarket (use caixa / funcionario_supermercado)`;
    }
    return null;
  }
  const fixed = FIXED_CAST_ROLES[id];
  if (!fixed) return null; // unknown extra — allow
  if (place === 'other') return null;
  if (!fixed.places.includes(place)) {
    return `${id} (${fixed.role}) is out of place in ${place}`;
  }
  return null;
}
