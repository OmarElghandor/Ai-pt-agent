import { Redirect, useLocalSearchParams } from 'expo-router';

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default function MicroClipRedirect() {
  const params = useLocalSearchParams<{
    series?: string;
    clip?: string;
    mode?: string;
  }>();
  const series = first(params.series);
  const clip = first(params.clip);
  const mode = first(params.mode);
  if (!series) return <Redirect href="/micro" />;
  return (
    <Redirect
      href={{
        pathname: '/micro/[series]',
        params: {
          series,
          ...(clip ? { clip } : {}),
          ...(mode ? { mode } : {}),
        },
      }}
    />
  );
}
