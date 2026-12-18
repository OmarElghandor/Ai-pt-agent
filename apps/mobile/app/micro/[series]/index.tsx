import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MicroSeriesScreen } from '../../../src/library/MicroSeries';

export default function MicroSeriesRoute() {
  const { t } = useTranslation();
  const { series } = useLocalSearchParams<{ series?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: t('library.microSeries') }} />
      {typeof series === 'string' ? (
        <MicroSeriesScreen seriesSlug={series} />
      ) : null}
    </>
  );
}
