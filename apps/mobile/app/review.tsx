import { Redirect, useLocalSearchParams } from 'expo-router';

/** Old /review week stub — week sessions live at /week-review; daily review is the tab. */
export default function ReviewRedirect() {
  const { week, repeat } = useLocalSearchParams<{
    week?: string;
    repeat?: string;
  }>();
  if (week) {
    return (
      <Redirect
        href={{
          pathname: '/week-review',
          params: { week, ...(repeat === '1' ? { repeat: '1' } : {}) },
        }}
      />
    );
  }
  return <Redirect href="/(tabs)/review" />;
}
