'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

type ImageCard = {
  key: string;
  item_id: string | null;
  manifest_source: string;
  aspect: string;
  ratio: string;
  characters: string[];
  source: 'authored' | 'generated' | 'override';
  scene_prompt: string | null;
  prompt_override: string | null;
  final_prompt: string;
  status: string;
  reason: string | null;
  url: string | null;
  cost_usd: number | null;
  attempts_count?: number;
};

type CostRollup = {
  total_usd: number;
  refs_usd: number;
  output_usd: number;
  qa_usd: number;
  retries: number;
  flagged: number;
  generated: number;
  reused: number;
};

type ImagesPayload = {
  images?: ImageCard[];
  queued?: number;
  generating?: number;
  ready?: number;
  missing?: number;
  flagged?: number;
  blocked?: number;
  estimate_usd_for_missing?: number;
  cost?: CostRollup;
  error?: string;
};

export type LessonImagesAdminHandle = {
  /** Enqueue missing (or force-all) images and poll until idle; refreshes counts. */
  generateMissing: (force?: boolean) => Promise<{
    started: boolean;
    missing: number;
    message?: string;
  }>;
  refresh: () => Promise<void>;
};

const SOURCE_LABEL: Record<ImageCard['source'], string> = {
  authored: 'authored',
  generated: 'generated',
  override: 'override',
};

const SOURCE_STYLE: Record<ImageCard['source'], { bg: string; color: string }> = {
  authored: { bg: '#e5e9df', color: '#4d6151' },
  generated: { bg: '#d9e1d9', color: '#666963' },
  override: { bg: '#efe7dc', color: '#7a5e30' },
};

const POLL_MS = 1500;
const POLL_CAP_MS = 45 * 60 * 1000;

function isInFlight(status: string): boolean {
  return status === 'queued' || status === 'generating';
}

type Props = {
  day: number;
  onBusyChange?: (busy: boolean) => void;
  onMessage?: (message: string | null) => void;
  onError?: (error: string | null) => void;
};

export const LessonImagesAdmin = forwardRef<LessonImagesAdminHandle, Props>(
  function LessonImagesAdminInner(
    { day, onBusyChange, onMessage, onError },
    ref,
  ) {
    const [images, setImages] = useState<ImageCard[]>([]);
    const [ready, setReady] = useState(0);
    const [missing, setMissing] = useState(0);
    const [estimateUsd, setEstimateUsd] = useState(0);
    const [queued, setQueued] = useState(0);
    const [generating, setGenerating] = useState(0);
    const [cost, setCost] = useState<CostRollup | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [batchBusy, setBatchBusy] = useState(false);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pollStartedRef = useRef<number | null>(null);

    const stopPoll = useCallback(() => {
      if (pollRef.current) {
        clearTimeout(pollRef.current);
        pollRef.current = null;
      }
      pollStartedRef.current = null;
    }, []);

    const applyPayload = useCallback((json: ImagesPayload) => {
      const rows = json.images ?? [];
      setImages(rows);
      setReady(json.ready ?? rows.filter((r) => r.status === 'ready').length);
      setMissing(json.missing ?? 0);
      setEstimateUsd(json.estimate_usd_for_missing ?? 0);
      setQueued(json.queued ?? 0);
      setGenerating(json.generating ?? 0);
      setCost(json.cost ?? null);
      const next: Record<string, string> = {};
      for (const row of rows) {
        next[row.key] = row.prompt_override ?? row.scene_prompt ?? '';
      }
      setDrafts(next);
      return rows;
    }, []);

    const load = useCallback(async () => {
      setError(null);
      onError?.(null);
      const res = await fetch(`/api/v2/admin/images?day=${day}`);
      const json = (await res.json().catch(() => null)) as ImagesPayload | null;
      if (!res.ok) {
        const msg = json?.error ?? `load failed (${res.status})`;
        setError(msg);
        onError?.(msg);
        return [];
      }
      return applyPayload(json ?? {});
    }, [applyPayload, day, onError]);

    const setBusy = useCallback(
      (busy: boolean) => {
        setBatchBusy(busy);
        onBusyChange?.(busy);
      },
      [onBusyChange],
    );

    const pollUntilIdle = useCallback(async () => {
      stopPoll();
      pollStartedRef.current = Date.now();

      const tick = async () => {
        const rows = await load();
        const inflight = rows.some((r) => isInFlight(r.status));
        const elapsed =
          pollStartedRef.current != null
            ? Date.now() - pollStartedRef.current
            : 0;
        if (!inflight || elapsed >= POLL_CAP_MS) {
          // Final load so ready/missing match Mongo after the last flip.
          await load();
          stopPoll();
          setBusy(false);
          setBusyKey(null);
          return;
        }
        pollRef.current = setTimeout(() => {
          void tick();
        }, POLL_MS);
      };

      await tick();
    }, [load, setBusy, stopPoll]);

    useEffect(() => {
      void load();
      return () => stopPoll();
    }, [load, stopPoll]);

    async function saveOverride(row: ImageCard) {
      setBusyKey(row.key);
      setError(null);
      onError?.(null);
      try {
        const res = await fetch('/api/v2/admin/images', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: row.key,
            prompt_override: drafts[row.key] ?? '',
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!res.ok) throw new Error(json?.error ?? `save failed (${res.status})`);
        await load();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        onError?.(msg);
      } finally {
        setBusyKey(null);
      }
    }

    async function regenerate(row: ImageCard) {
      setBusyKey(row.key);
      setError(null);
      onError?.(null);
      try {
        const body =
          row.manifest_source === 'story_scene'
            ? { kind: 'story_scene', day, force: true }
            : {
                kind: 'item',
                day,
                item_id: row.item_id ?? row.key,
                force: true,
              };
        const res = await fetch('/api/v2/admin/images/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const json = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!res.ok) throw new Error(json?.error ?? `generate failed (${res.status})`);
        setBusy(true);
        await pollUntilIdle();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        onError?.(msg);
        setBusyKey(null);
        setBusy(false);
      }
    }

    const generateMissing = useCallback(
      async (force = false, confirmOverCap = false) => {
        setBusy(true);
        setError(null);
        onError?.(null);
        onMessage?.(null);
        try {
          const res = await fetch('/api/v2/admin/images/generate-missing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              day,
              force,
              confirm_over_cap: confirmOverCap,
            }),
          });
          const json = (await res.json().catch(() => null)) as {
            error?: string;
            missing?: number;
            started?: boolean;
            jobIds?: string[];
            estimate_usd?: number;
            message?: string;
            reused?: number;
            blocked?: number;
            used?: number;
            limit?: number;
          } | null;
          if (res.status === 409 && json?.error === 'needs_confirm_over_cap') {
            const ok = window.confirm(
              `${json.message ?? 'Over daily lesson image cap.'}\nEstimate ~$${(json.estimate_usd ?? 0).toFixed(2)}. Continue?`,
            );
            if (!ok) {
              setBusy(false);
              onMessage?.('Cancelled — over daily cap.');
              return {
                started: false,
                missing: json.missing ?? 0,
                message: 'Cancelled',
              };
            }
            return generateMissing(force, true);
          }
          if (!res.ok) {
            throw new Error(json?.error ?? `generate-missing failed (${res.status})`);
          }
          const started =
            Boolean(json?.started) || (json?.jobIds?.length ?? 0) > 0;
          const missingCount = json?.missing ?? 0;
          if (!force && (missingCount === 0 || !started)) {
            setBusy(false);
            await load();
            const msg = json?.message ?? 'No missing images to generate.';
            onMessage?.(msg);
            return { started: false, missing: missingCount, message: msg };
          }
          if (force && !started) {
            setBusy(false);
            await load();
            const msg = json?.message ?? 'No images to regenerate.';
            onMessage?.(msg);
            return { started: false, missing: missingCount, message: msg };
          }
          const est =
            json?.estimate_usd != null
              ? ` (~$${json.estimate_usd.toFixed(2)})`
              : '';
          const reuseNote =
            json?.reused != null
              ? ` · reuse ${json.reused}${json.blocked ? ` · blocked ${json.blocked}` : ''}`
              : '';
          onMessage?.(
            force
              ? `Generating all images${est}${reuseNote}…`
              : `Generating ${missingCount} missing images${est}${reuseNote}…`,
          );
          await pollUntilIdle();
          onMessage?.(
            force
              ? 'Image regenerate finished.'
              : 'Missing image generate finished.',
          );
          return { started: true, missing: missingCount, message: json?.message };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setError(msg);
          onError?.(msg);
          setBusy(false);
          throw err;
        }
      },
      [day, load, onError, onMessage, pollUntilIdle, setBusy],
    );

    useImperativeHandle(
      ref,
      () => ({
        generateMissing,
        refresh: async () => {
          await load();
        },
      }),
      [generateMissing, load],
    );

    async function copyCoreItems(row: ImageCard) {
      const payload = {
        ratio: row.ratio,
        characters: row.characters,
        prompt: (drafts[row.key] ?? row.scene_prompt ?? '').trim(),
      };
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopiedKey(row.key);
      setTimeout(() => setCopiedKey((k) => (k === row.key ? null : k)), 1500);
    }

    const inFlight = queued + generating > 0 || batchBusy;
    const estimateLabel =
      estimateUsd > 0 ? ` · ~$${estimateUsd.toFixed(2)}` : '';
    const total = images.length;

    return (
      <section style={{ marginBottom: 24 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <h2 style={{ fontSize: 16, margin: 0 }}>الصور</h2>
              <span style={{ fontSize: 12, color: '#555' }}>
                جاهز {ready} · ناقص {missing} · الكل {total}
              </span>
            </div>
            {cost ? (
              <span style={{ fontSize: 11, color: '#666' }}>
                تكلفة ${cost.total_usd.toFixed(3)} (refs ${cost.refs_usd.toFixed(3)} ·
                out ${cost.output_usd.toFixed(3)} · QA ${cost.qa_usd.toFixed(3)}) ·
                retries {cost.retries} · flagged {cost.flagged} · gen{' '}
                {cost.generated} · reuse {cost.reused}
              </span>
            ) : null}
          </div>
          <div
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            {inFlight ? (
              <span style={{ fontSize: 12, color: '#b45309' }}>
                جاري التوليد… ({queued} queued · {generating} generating)
              </span>
            ) : null}
            <button
              type="button"
              disabled={batchBusy || missing === 0}
              onClick={() => void generateMissing(false)}
              title={
                missing === 0
                  ? 'No missing images'
                  : `Generate ${missing} missing images${estimateLabel}`
              }
            >
              {batchBusy
                ? '…'
                : `ولّد الصور الناقصة (${missing}${estimateLabel})`}
            </button>
            <button
              type="button"
              disabled={batchBusy || images.length === 0}
              onClick={() => void generateMissing(true)}
              title={
                images.length === 0
                  ? 'No images in the manifest'
                  : `Force regenerate all ${images.length} images`
              }
            >
              {batchBusy ? '…' : `أعد توليد الكل (${images.length})`}
            </button>
            <button
              type="button"
              onClick={() => void load()}
              disabled={batchBusy}
            >
              Refresh
            </button>
          </div>
        </div>
        {error ? (
          <p style={{ color: '#b45309', fontSize: 13, marginBottom: 12 }}>
            {error}
          </p>
        ) : null}
        {images.length === 0 ? (
          <p style={{ fontSize: 13, color: '#666' }}>
            No image keys in the manifest.
          </p>
        ) : (
          <div style={{ display: 'grid', gap: 14 }}>
            {images.map((row) => {
              const badge = SOURCE_STYLE[row.source];
              const busy = busyKey === row.key || isInFlight(row.status);
              return (
                <article
                  key={row.key}
                  style={{
                    border: '1px solid #e5e7eb',
                    borderRadius: 8,
                    padding: 12,
                    display: 'grid',
                    gridTemplateColumns: '140px 1fr',
                    gap: 12,
                  }}
                >
                  <div>
                    {row.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={row.url}
                        alt={row.key}
                        style={{
                          width: '100%',
                          borderRadius: 6,
                          border: '1px solid #eee',
                          background: '#fafafa',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          aspectRatio: '4 / 3',
                          borderRadius: 6,
                          background: '#f3f4f6',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 12,
                          color: '#6b7280',
                        }}
                      >
                        لا صورة
                      </div>
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 8,
                        alignItems: 'center',
                        marginBottom: 6,
                      }}
                    >
                      <code style={{ fontSize: 12 }}>{row.key}</code>
                      <span
                        style={{
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: badge.bg,
                          color: badge.color,
                        }}
                      >
                        {SOURCE_LABEL[row.source]}
                      </span>
                      <span style={{ fontSize: 12, color: '#555' }}>
                        {row.status}
                        {row.reason ? ` · ${row.reason}` : ''}
                      </span>
                      {row.cost_usd != null && row.cost_usd > 0 ? (
                        <span style={{ fontSize: 11, color: '#666' }}>
                          ${Number(row.cost_usd).toFixed(3)}
                          {row.attempts_count
                            ? ` · ${row.attempts_count} attempt${row.attempts_count === 1 ? '' : 's'}`
                            : ''}
                        </span>
                      ) : null}
                    </div>
                    <p style={{ fontSize: 12, color: '#666', margin: '0 0 8px' }}>
                      ratio {row.ratio} · chars{' '}
                      {(row.characters ?? []).join(', ') || '—'}
                    </p>
                    <label
                      style={{ display: 'block', fontSize: 12, marginBottom: 4 }}
                    >
                      edit prompt (scene)
                    </label>
                    <textarea
                      value={drafts[row.key] ?? ''}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [row.key]: e.target.value,
                        }))
                      }
                      rows={4}
                      style={{
                        width: '100%',
                        fontSize: 12,
                        fontFamily: 'ui-monospace, monospace',
                        marginBottom: 8,
                      }}
                    />
                    <label
                      style={{ display: 'block', fontSize: 12, marginBottom: 4 }}
                    >
                      final prompt
                    </label>
                    <pre
                      style={{
                        fontSize: 11,
                        background: '#f9fafb',
                        border: '1px solid #eee',
                        borderRadius: 6,
                        padding: 8,
                        maxHeight: 160,
                        overflow: 'auto',
                        whiteSpace: 'pre-wrap',
                        marginBottom: 8,
                      }}
                    >
                      {row.final_prompt ||
                        '(empty — generate first for generated specs)'}
                    </pre>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button
                        type="button"
                        disabled={busy || batchBusy}
                        onClick={() => void saveOverride(row)}
                      >
                        {busyKey === row.key ? '…' : 'Save override'}
                      </button>
                      <button
                        type="button"
                        disabled={busy || batchBusy}
                        onClick={() => void regenerate(row)}
                      >
                        {busyKey === row.key || isInFlight(row.status)
                          ? '…'
                          : 'Regenerate'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void copyCoreItems(row)}
                      >
                        {copiedKey === row.key ? 'Copied' : 'انسخ لـ core-items'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  },
);

LessonImagesAdmin.displayName = 'LessonImagesAdmin';
