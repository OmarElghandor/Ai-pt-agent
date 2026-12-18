import {
  cacheDirectory,
  downloadAsync,
  getInfoAsync,
  makeDirectoryAsync,
} from 'expo-file-system/legacy';

const CACHE_SUBDIR = 'az-audio';

function cacheRoot(): string {
  const root = cacheDirectory;
  if (!root) throw new Error('cacheDirectory unavailable');
  return `${root}${CACHE_SUBDIR}/`;
}

/** Stable short key for a remote URL (no crypto dep). */
export function cacheKeyForUrl(url: string): string {
  let h = 2166136261;
  for (let i = 0; i < url.length; i++) {
    h ^= url.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16);
  const extMatch = url.match(/\.(m4a|mp3|wav|ogg|webm|aac)(?:\?|$)/i);
  const ext = extMatch?.[1]?.toLowerCase() ?? 'm4a';
  return `${hex}.${ext}`;
}

async function ensureCacheDir(): Promise<string> {
  const dir = cacheRoot();
  const info = await getInfoAsync(dir);
  if (!info.exists) {
    await makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

/**
 * Download `url` into the app cache (or return existing file).
 * Returns a local `file://` URI suitable for expo-audio.
 */
export async function cacheRemoteAudio(url: string): Promise<string> {
  if (url.startsWith('file://') || url.startsWith('content://')) {
    return url;
  }
  const dir = await ensureCacheDir();
  const dest = `${dir}${cacheKeyForUrl(url)}`;
  const existing = await getInfoAsync(dest);
  if (existing.exists && !existing.isDirectory) {
    return dest;
  }
  const result = await downloadAsync(url, dest);
  return result.uri;
}

/** Prefetch many URLs in parallel; failures are returned per-id. */
export async function prefetchAudioUrls(
  entries: { id: string; url: string }[],
): Promise<Map<string, { ok: true; playUri: string } | { ok: false; error: string }>> {
  const out = new Map<
    string,
    { ok: true; playUri: string } | { ok: false; error: string }
  >();
  await Promise.all(
    entries.map(async ({ id, url }) => {
      try {
        const playUri = await cacheRemoteAudio(url);
        out.set(id, { ok: true, playUri });
      } catch (err) {
        out.set(id, {
          ok: false,
          error: err instanceof Error ? err.message : 'prefetch failed',
        });
      }
    }),
  );
  return out;
}
