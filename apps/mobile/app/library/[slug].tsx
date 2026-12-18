import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EpisodePlayer } from '../../src/library/EpisodePlayer';

export default function LibraryEpisodeScreen() {
  const { t } = useTranslation();
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: t('library.title') }} />
      {typeof slug === 'string' ? <EpisodePlayer slug={slug} /> : null}
    </>
  );
}
