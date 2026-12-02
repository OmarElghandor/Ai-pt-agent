'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  arDigits,
  LibraryErrorCard,
  STATUS_LABEL_AR,
} from '@/components/v2/admin/libraryAdminUi';

type Props = {
  slug: string;
  stages: Record<string, { status: string; stale?: boolean }>;
  onStagesChange?: () => void;
};

type CastRow = {
  voice_key: string;
  role?: string;
  role_eg?: string;
  learner?: boolean;
  placeholder: boolean;
  approved: boolean;
  gender?: string | null;
  env_key?: string;
  status?: 'set' | 'missing';
  stability?: unknown;
  similarity?: unknown;
  style?: unknown;
};

type AudioLine = {
  line_index: number;
  ready: boolean;
  cost_chars: number;
  stale?: boolean;
  status?: string;
  error?: string;
  url?: string | null;
};

type ImageRow = {
  key: string;
  kind: string;
  status: string;
  url?: string | null;
  spec: string;
};

export default function LibraryRemainingStages({
  slug,
  stages,
  onStagesChange,
}: Props) {
  const [voicesCast, setVoicesCast] = useState<CastRow[]>([]);
  const [pool, setPool] = useState<{ key: string; gender?: string | null }[]>([]);
  const [apiKeySet, setApiKeySet] = useState(false);
  const [speedByLevel, setSpeedByLevel] = useState<Record<string, unknown>>({});
  const [targetLevel, setTargetLevel] = useState(1);
  const [publishedEditing, setPublishedEditing] = useState(false);
  const [audio, setAudio] = useState<{
    build_chars: number;
    monthly_left: number | null;
    monthly_used?: number | null;
    monthly_cap?: number | null;
    new_chars?: number;
    changed_chars?: number;
    unchanged_chars?: number;
    estimated_credits?: number;
    lines: AudioLine[];
    stitched_url?: string | null;
    blocked?: boolean;
    block_reason?: string;
  } | null>(null);
  const [images, setImages] = useState<{
    rows: ImageRow[];
    estimate_usd_for_missing: number;
    default_prompt?: string;
    active?: boolean;
  } | null>(null);
  const [imagePrompt, setImagePrompt] = useState('');
  const [promptTouched, setPromptTouched] = useState(false);
  const [publish, setPublish] = useState<{
    ok: boolean;
    items: { id: string; label: string; ok: boolean }[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [v, a, i, p, ep, vm] = await Promise.all([
      fetch(`/api/v2/admin/library/episodes/${slug}/voices-check`),
      fetch(`/api/v2/admin/library/episodes/${slug}/audio`),
      fetch(`/api/v2/admin/library/episodes/${slug}/images`),
      fetch(`/api/v2/admin/library/episodes/${slug}/publish`),
      fetch(`/api/v2/admin/library/episodes/${slug}`),
      fetch('/api/v2/admin/library/voices/manage'),
    ]);
    let envByKey = new Map<string, { env_key?: string; status?: string; stability?: unknown; similarity?: unknown; style?: unknown }>();
    if (vm.ok) {
      const j = (await vm.json()) as {
        voices: {
          key: string;
          env_key?: string;
          status?: 'set' | 'missing';
          stability?: unknown;
          similarity?: unknown;
          style?: unknown;
        }[];
        settings?: {
          api_key_status?: string;
          speed_by_level?: Record<string, unknown>;
        };
      };
      envByKey = new Map(j.voices.map((x) => [x.key, x]));
      setApiKeySet(j.settings?.api_key_status === 'set');
      setSpeedByLevel(j.settings?.speed_by_level ?? {});
    }
    if (v.ok) {
      const j = (await v.json()) as {
        cast: CastRow[];
        pool: { key: string; gender?: string | null }[];
      };
      setVoicesCast(
        (j.cast ?? []).map((c) => {
          const env = envByKey.get(c.voice_key);
          return {
            ...c,
            env_key: env?.env_key,
            status: (env?.status as 'set' | 'missing') ?? (c.placeholder ? 'missing' : 'set'),
            stability: env?.stability,
            similarity: env?.similarity,
            style: env?.style,
          };
        }),
      );
      setPool(j.pool ?? []);
    }
    if (a.ok) setAudio(await a.json());
    if (i.ok) {
      const imgJson = (await i.json()) as {
        rows: ImageRow[];
        estimate_usd_for_missing: number;
        default_prompt?: string;
        active?: boolean;
      };
      setImages(imgJson);
      if (!promptTouched && imgJson.default_prompt) {
        setImagePrompt(imgJson.default_prompt);
      }
    }
    if (p.ok) setPublish(await p.json());
    if (ep.ok) {
      const j = (await ep.json()) as {
        episode?: {
          target_level?: number;
          status?: string;
          published_version?: number | null;
          version?: number;
        } | null;
      };
      if (j.episode) {
        setTargetLevel(j.episode.target_level ?? 1);
        setPublishedEditing(
          Boolean(
            j.episode.published_version != null &&
              j.episode.status === 'draft' &&
              j.episode.version !== j.episode.published_version,
          ),
        );
      }
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load, stages]);

  const imagesActive =
    images?.active ||
    (images?.rows ?? []).some(
      (r) => r.status === 'queued' || r.status === 'generating',
    );

  useEffect(() => {
    if (!imagesActive) return;
    const t = setInterval(() => {
      void load();
    }, 2500);
    return () => clearInterval(t);
  }, [imagesActive, load]);

  const missingEnv = useMemo(() => {
    const keys = voicesCast
      .filter((c) => c.status === 'missing' || !c.voice_key)
      .map((c) => c.env_key || `LIBRARY_VOICE_${(c.voice_key || '?').toUpperCase()}`);
    return [...new Set(keys)];
  }, [voicesCast]);

  const audioBlocked =
    !apiKeySet ||
    missingEnv.length > 0 ||
    audio?.blocked === true ||
    stages.voices?.status === 'missing';

  async function post(url: string, body: Record<string, unknown> = {}, tag = 'job') {
    setBusy(tag);
    setError(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      await load();
      onStagesChange?.();
    } finally {
      setBusy(null);
    }
  }

  function copyEnv(key: string) {
    void navigator.clipboard?.writeText(key);
  }

  async function startImageJobs(force = false) {
    setBusy('images');
    setError(null);
    try {
      const res = await fetch(
        `/api/v2/admin/library/episodes/${slug}/images`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'generate',
            prompt: imagePrompt,
            force,
          }),
        },
      );
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      await load();
      onStagesChange?.();
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {error ? (
        <LibraryErrorCard message={error} onRetry={() => void load()} />
      ) : null}

      {publishedEditing ? (
        <p className="rounded-v2-row border border-v2-attention bg-v2-attention/15 px-3 py-2 text-sm">
          بتعدّل نسخة جديدة — المنشور لسه زي ما هو
        </p>
      ) : null}

      {/* e. Voices */}
      <section
        id="stage-voices"
        className="space-y-3 rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium text-v2-ink">الأصوات</h2>
          <span className="text-xs text-v2-ink-muted">
            {STATUS_LABEL_AR[stages.voices?.status ?? ''] ?? stages.voices?.status}
          </span>
        </div>

        {missingEnv.length > 0 ? (
          <p className="rounded-v2-row border border-v2-attention bg-v2-attention/15 px-3 py-2 text-sm">
            ناقص في <code dir="ltr">.env.local</code>:{' '}
            <span dir="ltr">{missingEnv.join('، ')}</span> — ضيفهم واعمل restart
          </p>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="text-xs text-v2-ink-muted">
              <tr>
                <th className="px-2 py-1 text-start">الاسم / الدور</th>
                <th className="px-2 py-1 text-start">الصوت</th>
                <th className="px-2 py-1 text-start">env</th>
                <th className="px-2 py-1 text-start">الحالة</th>
                <th className="px-2 py-1 text-start">إعدادات</th>
                <th className="px-2 py-1 text-start">السرعة</th>
                <th className="px-2 py-1 text-start">تبديل</th>
              </tr>
            </thead>
            <tbody>
              {voicesCast.map((c) => {
                const unusedPool = pool.filter(
                  (p) =>
                    (!c.gender || p.gender === c.gender) &&
                    !voicesCast.some((x) => x.voice_key === p.key),
                );
                return (
                  <tr key={c.voice_key} className="border-t border-v2-line">
                    <td className="px-2 py-1.5">
                      {c.role_eg || c.role || '—'}
                      {c.learner ? ' · متعلم' : ''}
                    </td>
                    <td className="px-2 py-1.5" dir="ltr">
                      {c.voice_key}
                    </td>
                    <td className="px-2 py-1.5">
                      {c.env_key ? (
                        <button
                          type="button"
                          className="font-[family-name:var(--font-v2-target)] text-xs text-v2-primary underline"
                          dir="ltr"
                          onClick={() => copyEnv(c.env_key!)}
                          title="نسخ"
                        >
                          {c.env_key}
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      {c.status === 'set' ? (
                        <span className="text-v2-success-text">✓</span>
                      ) : (
                        <span className="text-v2-attention">ناقص</span>
                      )}
                    </td>
                    <td
                      className="px-2 py-1.5 font-[family-name:var(--font-v2-target)] text-xs text-v2-ink-muted"
                      dir="ltr"
                    >
                      s={String(c.stability ?? '—')} · sim=
                      {String(c.similarity ?? '—')} · sty={String(c.style ?? '—')}
                    </td>
                    <td className="px-2 py-1.5" dir="ltr">
                      {String(speedByLevel[`L${targetLevel}`] ?? speedByLevel[String(targetLevel)] ?? '—')}
                    </td>
                    <td className="px-2 py-1.5">
                      {unusedPool.length ? (
                        <select
                          className="rounded border border-v2-line px-1 py-0.5 text-xs"
                          defaultValue=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            void post(
                              `/api/v2/admin/library/episodes/${slug}/voices-check`,
                              {
                                action: 'swap',
                                from_key: c.voice_key,
                                to_key: e.target.value,
                              },
                              'swap',
                            );
                          }}
                        >
                          <option value="">—</option>
                          {unusedPool.map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.key}
                            </option>
                          ))}
                        </select>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null}
            className="rounded-v2-chip border border-v2-line px-3 py-1 text-sm disabled:opacity-40"
            onClick={() =>
              void post(
                `/api/v2/admin/library/episodes/${slug}/voices-check`,
                { action: 'assign_pools' },
                'pool',
              )
            }
          >
            وزّع أصوات الـ pool
          </button>
          <button
            type="button"
            disabled={busy !== null}
            className="rounded-v2-chip bg-v2-action px-3 py-1 text-sm text-white disabled:opacity-40"
            onClick={() =>
              void post(
                `/api/v2/admin/library/episodes/${slug}/voices-check`,
                { action: 'refresh' },
                'refresh',
              )
            }
          >
            حدّث الفحص
          </button>
          <Link
            href="/v2-admin/library/voices"
            className="rounded-v2-chip border border-v2-line px-3 py-1 text-sm"
          >
            صفحة الأصوات
          </Link>
          {apiKeySet ? (
            <span className="text-xs text-v2-ink-muted self-center">
              اسمع العينة من صفحة الأصوات (لما تتجهز)
            </span>
          ) : null}
        </div>
      </section>

      {/* f. Audio */}
      <section
        id="stage-audio"
        className="space-y-3 rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium text-v2-ink">الصوت</h2>
          <span className="text-xs text-v2-ink-muted">
            {STATUS_LABEL_AR[stages.audio?.status ?? ''] ?? stages.audio?.status}
          </span>
        </div>

        {audioBlocked ? (
          <p className="rounded-v2-row border border-v2-attention bg-v2-attention/15 px-3 py-2 text-sm">
            {missingEnv.length > 0
              ? `ناقص في .env.local: ${missingEnv.join('، ')} — ضيفهم واعمل restart`
              : !apiKeySet
                ? 'ELEVENLABS_API_KEY ناقص — البناء متوقف'
                : audio?.block_reason ?? 'البناء متوقف لحد ما الأصوات تبقى جاهزة'}
          </p>
        ) : null}

        {audio?.stitched_url ? (
          <div className="rounded-v2-row border border-v2-line bg-v2-paper p-3">
            <p className="mb-2 text-sm font-medium">معاينة كاملة</p>
            <audio controls src={audio.stitched_url} className="w-full" />
            <Link
              href={`/library/${slug}?preview=1`}
              target="_blank"
              className="mt-2 inline-block text-sm text-v2-primary underline"
            >
              افتح مشغّل المتعلم
            </Link>
          </div>
        ) : null}

        <div className="rounded-v2-row border border-v2-line bg-v2-paper p-3 text-sm space-y-1">
          <p>
            حروف جديدة:{' '}
            <span dir="ltr">{audio?.new_chars ?? audio?.build_chars ?? '—'}</span>
            {' · '}
            متغيرة: <span dir="ltr">{audio?.changed_chars ?? '—'}</span>
            {' · '}
            جاهزة: <span dir="ltr">{audio?.unchanged_chars ?? '—'}</span>
          </p>
          <p>
            تقدير:{' '}
            <span dir="ltr">
              {audio?.estimated_credits ?? audio?.build_chars ?? '—'} credits
            </span>
          </p>
          <p>
            الحد الشهري:{' '}
            <span dir="ltr">
              {audio?.monthly_used ?? '—'} / {audio?.monthly_cap ?? '—'}
            </span>
            {audio?.monthly_left != null
              ? ` · باقي ${audio.monthly_left}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null}
            className="rounded-v2-chip border border-v2-line px-3 py-1.5 text-sm disabled:opacity-40"
            onClick={() => void load()}
          >
            احسب التكلفة
          </button>
          <button
            type="button"
            disabled={busy !== null || audioBlocked}
            className="rounded-v2-chip bg-v2-action px-3 py-1.5 text-sm text-white disabled:opacity-40"
            onClick={() =>
              void post(`/api/v2/admin/library/episodes/${slug}/audio`, {}, 'audio')
            }
          >
            {busy === 'audio' ? 'بيتبني…' : 'ابني الصوت'}
          </button>
        </div>

        {audio ? (
          <ul className="max-h-64 space-y-1 overflow-auto text-sm">
            {audio.lines.map((l) => {
              const st = l.error
                ? 'فشل'
                : l.ready && !l.stale
                  ? 'جاهز'
                  : l.stale
                    ? 'متغير'
                    : l.status === 'building'
                      ? 'بيتعمل'
                      : 'لسه';
              return (
                <li
                  key={l.line_index}
                  className={`flex flex-wrap items-center gap-2 rounded-v2-row border px-2 py-1.5 ${
                    l.error
                      ? 'border-[var(--color-v2-danger)]/40 bg-[var(--color-v2-danger)]/5'
                      : 'border-v2-line'
                  }`}
                >
                  <span>سطر {arDigits(l.line_index + 1)}</span>
                  <span
                    className={
                      l.error
                        ? 'text-[var(--color-v2-danger)]'
                        : l.stale
                          ? 'text-v2-attention'
                          : 'text-v2-ink-muted'
                    }
                  >
                    {st}
                  </span>
                  {l.url ? <audio controls src={l.url} className="h-8 max-w-[12rem]" /> : null}
                  <div className="h-1 flex-1 min-w-[4rem] rounded bg-v2-line">
                    <div
                      className="h-full rounded bg-v2-primary"
                      style={{
                        width: l.ready ? '100%' : l.stale ? '40%' : '10%',
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null || audioBlocked}
                    className="text-xs text-v2-primary underline disabled:opacity-40"
                    onClick={() =>
                      void post(
                        `/api/v2/admin/library/episodes/${slug}/audio`,
                        { line_index: l.line_index },
                        `audio-${l.line_index}`,
                      )
                    }
                  >
                    ابني السطر ده تاني ({l.cost_chars})
                  </button>
                  {l.error ? (
                    <span className="w-full text-xs text-[var(--color-v2-danger)]">
                      {l.error}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      {/* g. Images — brief prompt + start job */}
      <section
        id="stage-images"
        className="space-y-3 rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium text-v2-ink">الصور</h2>
          <span className="text-xs text-v2-ink-muted">
            {STATUS_LABEL_AR[stages.images?.status ?? ''] ??
              stages.images?.status}
            {' · '}
            تقدير: $
            {images?.estimate_usd_for_missing?.toFixed?.(2) ??
              images?.estimate_usd_for_missing ??
              '—'}
          </span>
        </div>

        <label className="block space-y-1 text-sm">
          <span className="text-v2-ink">وصف الصورة (brief)</span>
          <textarea
            rows={4}
            value={imagePrompt}
            onChange={(e) => {
              setPromptTouched(true);
              setImagePrompt(e.target.value);
            }}
            placeholder="وصف قصير للمكان والمزاج…"
            className="w-full rounded-v2-row border border-v2-line bg-v2-paper px-3 py-2 text-sm"
          />
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={
              busy !== null ||
              imagesActive ||
              !imagePrompt.trim() ||
              (images?.estimate_usd_for_missing ?? 0) <= 0
            }
            className="rounded-v2-chip bg-v2-action px-4 py-2 text-sm text-white disabled:opacity-40"
            onClick={() => void startImageJobs(false)}
          >
            {busy === 'images' || imagesActive
              ? 'بيتولّد…'
              : 'ابدأ توليد الصور'}
          </button>
          <button
            type="button"
            disabled={busy !== null || imagesActive || !imagePrompt.trim()}
            className="rounded-v2-chip border border-v2-line px-3 py-2 text-sm disabled:opacity-40"
            onClick={() => {
              if (
                window.confirm(
                  'هتعيد توليد كل الصور (حتى الجاهزة). التقدير يظهر فوق. كمّل؟',
                )
              ) {
                void startImageJobs(true);
              }
            }}
          >
            أعد التوليد كله
          </button>
          {(images?.estimate_usd_for_missing ?? 0) > 0 ? (
            <span className="text-xs text-v2-ink-muted">
              ≈ ${images!.estimate_usd_for_missing.toFixed(2)} للناقص
            </span>
          ) : (
            <span className="text-xs text-v2-ink-muted">مفيش صور ناقصة</span>
          )}
        </div>

        <ul className="space-y-2">
          {(images?.rows ?? []).map((row) => (
            <li
              key={row.key}
              className="flex flex-wrap items-center gap-3 rounded-v2-row border border-v2-line bg-v2-paper px-2 py-2"
            >
              {row.url && !row.url.startsWith('stub://') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={row.url}
                  alt=""
                  className="h-14 w-14 rounded object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded bg-v2-line/40 text-[10px] text-v2-ink-muted">
                  —
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-v2-ink-muted" dir="ltr">
                  {row.key}
                </p>
                <p className="text-sm">
                  {row.kind} ·{' '}
                  <span
                    className={
                      row.status === 'ready'
                        ? 'text-v2-success-text'
                        : row.status === 'failed'
                          ? 'text-[var(--color-v2-danger)]'
                          : row.status === 'queued' ||
                              row.status === 'generating'
                            ? 'text-v2-primary'
                            : 'text-v2-ink-muted'
                    }
                  >
                    {row.status}
                  </span>
                </p>
              </div>
            </li>
          ))}
          {(images?.rows ?? []).length === 0 ? (
            <li className="text-sm text-v2-ink-muted">مفيش مفاتيح صور لسه.</li>
          ) : null}
        </ul>
      </section>

      {/* h. Publish */}
      <section
        id="stage-publish"
        className="space-y-3 rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft"
      >
        <h2 className="text-lg font-medium text-v2-ink">النشر</h2>
        <ul className="space-y-1 text-sm">
          {(publish?.items ?? []).map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2">
              <span className={item.ok ? 'text-v2-success-text' : 'text-v2-attention'}>
                {item.ok ? '✓' : '✗'}
              </span>
              <span>{item.label}</span>
              {!item.ok ? (
                <a
                  href={`#stage-${item.id === 'voices_env' ? 'voices' : item.id === 'voices' ? 'voices' : item.id}`}
                  className="text-xs text-v2-primary underline"
                >
                  روح
                </a>
              ) : null}
            </li>
          ))}
          <li className="text-v2-ink-muted">○ الصور اختيارية</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!publish?.ok || busy !== null}
            className="rounded-v2-chip bg-v2-action px-4 py-2 text-sm text-white disabled:opacity-40"
            onClick={() =>
              void post(
                `/api/v2/admin/library/episodes/${slug}/publish`,
                { action: 'publish' },
                'publish',
              )
            }
          >
            انشر
          </button>
          <button
            type="button"
            disabled={!publish?.ok || busy !== null}
            className="rounded-v2-chip border border-v2-action px-4 py-2 text-sm text-v2-action disabled:opacity-40"
            onClick={() =>
              void post(
                `/api/v2/admin/library/episodes/${slug}/publish`,
                { action: 'publish', new_version: true },
                'publish-new',
              )
            }
          >
            انشر النسخة الجديدة
          </button>
          <button
            type="button"
            disabled={busy !== null}
            className="rounded-v2-chip border border-v2-line px-4 py-2 text-sm disabled:opacity-40"
            onClick={() =>
              void post(
                `/api/v2/admin/library/episodes/${slug}/publish`,
                { action: 'hide' },
                'hide',
              )
            }
          >
            اخفي
          </button>
        </div>
      </section>
    </>
  );
}
