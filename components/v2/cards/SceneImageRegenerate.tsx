'use client';

import { useState } from 'react';
import { cloudinaryDisplayUrl } from '@/lib/v2/images/cloudinaryUrl';

type Props = {
  enabled?: boolean;
  imageKey: string;
  /** Scene brief for regen. الشغل server resolves authored EN if the key is work-owned. */
  scene: string;
  /** URL shown before regen — poll must see in-flight or a different ready URL. */
  previousUrl?: string | null;
  meaning_en?: string;
  person?: string | null;
  onReady?: (url: string) => void;
  className?: string;
};

const POLL_MS = 1500;
const POLL_CAP_MS = 15 * 60 * 1000;

function bustUrl(url: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_=${Date.now()}`;
}

function urlsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const strip = (u: string) => u.replace(/[?&]_=\d+/g, '').replace(/[?&]$/, '');
  return strip(a) === strip(b);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollUntilReady(
  key: string,
  previousUrl?: string | null,
): Promise<{ url?: string; error?: string }> {
  const started = Date.now();
  let sawInFlight = false;
  while (Date.now() - started < POLL_CAP_MS) {
    const res = await fetch(
      `/api/v2/admin/levels/images?view=one&key=${encodeURIComponent(key)}`,
    );
    const json = (await res.json().catch(() => null)) as {
      error?: string;
      status?: string;
      url?: string | null;
      reason?: string | null;
    } | null;
    if (!res.ok) {
      return { error: json?.error ?? `poll failed (${res.status})` };
    }
    const status = String(json?.status ?? 'missing');
    if (status === 'queued' || status === 'generating') {
      sawInFlight = true;
      await sleep(POLL_MS);
      continue;
    }
    if (status === 'failed' || status === 'blocked' || status === 'flagged') {
      return { error: json?.reason || status };
    }
    if (status === 'ready' && json?.url) {
      const sameAsBefore = urlsMatch(json.url, previousUrl);
      if (!sawInFlight && sameAsBefore && Date.now() - started < 8_000) {
        await sleep(POLL_MS);
        continue;
      }
      if (!sawInFlight && sameAsBefore) {
        return { error: 'regenerate did not replace the image' };
      }
      return { url: json.url };
    }
    await sleep(POLL_MS);
  }
  return { error: 'timed out waiting for image' };
}

/** Admin overlay: force-regen a scene.* key (work keys use authored EN on the server). */
export function SceneImageRegenerate({
  enabled = true,
  imageKey,
  scene,
  previousUrl,
  meaning_en,
  person,
  onReady,
  className,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!enabled || !imageKey.startsWith('scene.') || !scene.trim()) return null;

  async function run() {
    setBusy(true);
    setError(null);
    const beforeUrl = previousUrl ?? null;
    try {
      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'regenerate_one',
          key: imageKey,
          scene: scene.trim(),
          ...(meaning_en?.trim() ? { meaning_en: meaning_en.trim() } : {}),
          ...(person?.trim() ? { person: person.trim() } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        key?: string;
        started?: boolean;
        job_id?: string | null;
      };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      if (!json.started) {
        setError(json.error || 'not queued');
        return;
      }
      const key = typeof json.key === 'string' ? json.key : imageKey;
      const result = await pollUntilReady(key, beforeUrl);
      const displayUrl = result.url
        ? cloudinaryDisplayUrl(result.url, { aspect: '1:1', width: 600 })
        : null;
      if (displayUrl) {
        onReady?.(bustUrl(displayUrl));
      } else {
        setError(result.error || 'no url');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={[
        'pointer-events-auto absolute bottom-3 start-3 z-20 flex flex-col items-start gap-1',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <button
        type="button"
        disabled={busy}
        onClick={() => void run()}
        className="rounded-full bg-black/55 px-3 py-1.5 text-xs font-medium text-white backdrop-blur disabled:opacity-60"
      >
        {busy ? '…' : 'Regenerate'}
      </button>
      {error ? (
        <span className="max-w-[200px] rounded bg-black/50 px-2 py-0.5 text-[10px] text-amber-100">
          {error}
        </span>
      ) : null}
    </div>
  );
}
