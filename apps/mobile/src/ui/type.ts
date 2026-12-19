import { I18nManager, type TextStyle } from 'react-native';
import { fonts } from './fonts';

export function uiFont(weight: 'regular' | 'semibold' | 'bold' = 'regular'): TextStyle {
  if (I18nManager.isRTL) {
    if (weight === 'bold') return { fontFamily: fonts.arabicBold };
    if (weight === 'semibold') return { fontFamily: fonts.arabicSemi };
    return { fontFamily: fonts.arabic };
  }
  return {
    fontFamily: fonts.latin,
    fontWeight: weight === 'regular' ? '400' : weight === 'semibold' ? '600' : '700',
  };
}

export const latinFont: TextStyle = { fontFamily: fonts.latin };
