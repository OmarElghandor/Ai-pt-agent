import { getCurrentV2User } from '@/lib/v2/auth/session';
import { loadLibraryHome } from '@/lib/v2/apiLoaders/libraryHome';
import { LibraryHome } from '@/components/v2/library/LibraryHome';

export default async function LibraryPage() {
  const user = await getCurrentV2User();
  const { episodes } = await loadLibraryHome(user?.id ?? null);
  return <LibraryHome episodes={episodes} />;
}
