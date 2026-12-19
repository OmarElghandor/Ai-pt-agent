import type { TFunction } from 'i18next';

export function microLevelLabel(level: number, t: TFunction): string {
  if (level >= 1 && level <= 5) {
    return t(`micro.level${level}`);
  }
  return '';
}
