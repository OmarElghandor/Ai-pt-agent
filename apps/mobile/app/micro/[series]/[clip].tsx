import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MicroClipScreen } from '../../../src/library/MicroSeries';

export default function MicroClipRoute() {
  const { t } = useTranslation();
  const { series, clip } = useLocalSearchParams<{
    series?: string;
    clip?: string;
  }>();
  return (
    <>
      <Stack.Screen options={{ title: t('library.microTitle') }} />
      {typeof series === 'string' && typeof clip === 'string' ? (
        <MicroClipScreen seriesSlug={series} clipSlug={clip} />
      ) : null}
    </>
  );
}
