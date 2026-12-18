/** Lumina tokens from docs/az-talkie-v2/05-design-system.md — no hex outside theme. */

export const tokens = {
  paper: '#FFFFFF',
  panel: '#F2F5F4',
  card: '#FFFFFF',
  input: '#F7F9F8',
  nested: '#E8EDEC',
  line: '#D5DEDA',
  divider: '#E1E7E4',
  ink: '#202927',
  inkMuted: '#5F6B67',
  meta: '#737877',
  primary: '#0D9488',
  primaryStrong: '#075E57',
  primaryTint: '#D8F2EE',
  action: '#0D9488',
  success: '#0FA87E',
  attention: '#B7791F',
  attentionBg: '#F9EACB',
  danger: '#C62828',
} as const;

export type ThemeToken = keyof typeof tokens;
