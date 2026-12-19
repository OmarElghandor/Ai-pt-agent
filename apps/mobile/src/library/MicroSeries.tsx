import { Redirect, useLocalSearchParams } from 'expo-router';
import { MicroSeriesPlayer } from '../micro/MicroSeriesPlayer';

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

/** Old series list now opens the ClipSheet player. */
export function MicroSeriesScreen({ seriesSlug }: { seriesSlug: string }) {
  return <MicroSeriesPlayer seriesSlug={seriesSlug} />;
}

/** Old clip route redirects into the series player. */
export function MicroClipScreen({
  seriesSlug,
  clipSlug,
}: {
  seriesSlug: string;
  clipSlug: string;
}) {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode = first(params.mode);
  return (
    <Redirect
      href={{
        pathname: '/micro/[series]',
        params: {
          series: seriesSlug,
          clip: clipSlug,
          ...(mode ? { mode } : {}),
        },
      }}
    />
  );
}
