import { Stack, useLocalSearchParams } from 'expo-router';
import { MicroSeriesPlayer } from '../../../src/micro/MicroSeriesPlayer';

export default function MicroSeriesRoute() {
  const { series } = useLocalSearchParams<{ series?: string }>();
  const seriesSlug = Array.isArray(series) ? series[0] : series;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {typeof seriesSlug === 'string' ? (
        <MicroSeriesPlayer seriesSlug={seriesSlug} />
      ) : null}
    </>
  );
}
