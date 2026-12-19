import { Redirect } from 'expo-router';

/** Native v1 hides Library episodes (00 §0e). Micro clips stay at /micro. */
export default function LibraryEpisodeHidden() {
  return <Redirect href="/(tabs)" />;
}
