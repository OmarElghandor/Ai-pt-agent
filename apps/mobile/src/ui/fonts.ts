export const fonts = {
  latin: 'IBMPlexSans',
  arabic: 'IBMPlexSansArabic',
  arabicSemi: 'IBMPlexSansArabic-SemiBold',
  arabicBold: 'IBMPlexSansArabic-Bold',
  icons: 'MaterialSymbolsOutlined',
} as const;

/* Metro bundles local TTF files through require(). */
/* eslint-disable @typescript-eslint/no-require-imports */
export const fontAssets = {
  [fonts.latin]: require('../../assets/fonts/IBMPlexSans-Regular.ttf'),
  [fonts.arabic]: require('../../assets/fonts/IBMPlexSansArabic-Regular.ttf'),
  [fonts.arabicSemi]: require('../../assets/fonts/IBMPlexSansArabic-SemiBold.ttf'),
  [fonts.arabicBold]: require('../../assets/fonts/IBMPlexSansArabic-Bold.ttf'),
  [fonts.icons]: require('../../assets/fonts/MaterialSymbolsOutlined.ttf'),
};
/* eslint-enable @typescript-eslint/no-require-imports */
