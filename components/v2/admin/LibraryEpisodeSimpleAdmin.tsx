'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { arDigits, LEVEL_LABEL } from '@/components/v2/admin/libraryAdminUi';
import { FORMAT_LABEL_AR } from '@/lib/v2/library/formatBeats';
import type { LibraryFormat } from '@/lib/v2/library/types';

type Line = {
  speaker?: string;
  tl?: string;
  tl_f?: string;
  ar?: string;
};

type BriefPayload = {
  editor_json?: string;
  brief_hash?: string;
  script_brief_hash?: string | null;
  brief?: {
    number?: number;
    title_ar?: string;
    format?: string | null;
    target_level?: number;
    cast?: { voice_key?: string }[];
  };
  episode?: {
    title_ar?: string | null;
    title_tl?: string | null;
    status?: string;
    format?: string | null;
    target_level?: number;
    hook_line?: number | null;
    lines?: Line[];
    images?: { stitch_url?: string | null } | null;
    costs?: Record<string, number>;
    warnings?: { message?: string; code?: string }[];
  };
  stages?: { script?: { status?: string } };
};

type ImageRow = {
  key: string;
  kind: string;
  status: string;
  spec?: string;
  url?: string | null;
  error?: string | null;
};

type ImagesPayload = {
  rows?: ImageRow[];
  estimate_usd_for_missing?: number;
  jobs?: { pending?: number; running?: number };
};

type PublishCheck = {
  ok: boolean;
  items: { id: string; label: string; ok: boolean }[];
};

type JobView = {
  id: string;
  status: string;
  error?: string | null;
  result?: { progress?: string; audio_skipped?: boolean } | null;
};

function formatLabel(format: string | null | undefined): string {
  if (!format) return '—';
  return FORMAT_LABEL_AR[format as LibraryFormat] ?? format;
}

function parseEditorText(text: string): unknown {
  return JSON.parse(text) as unknown;
}

export default function LibraryEpisodeSimpleAdmin({ slug }: { slug: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [editorText, setEditorText] = useState('');
  const [meta, setMeta] = useState<BriefPayload | null>(null);
  const [voicesLine, setVoicesLine] = useState('الأصوات: —');
  const [images, setImages] = useState<ImagesPayload | null>(null);
  const [publish, setPublish] = useState<PublishCheck | null>(null);
  const [lessonBusy, setLessonBusy] = useState(false);
  const [lessonProgress, setLessonProgress] = useState<string | null>(null);
  const [imagesBusy, setImagesBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const hasScript = useMemo(() => {
    const lines = meta?.episode?.lines ?? [];
    return (
      meta?.stages?.script?.status === 'ready' ||
      (Array.isArray(lines) && lines.length > 0)
    );
  }, [meta]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [briefRes, imgRes, pubRes, voicesRes] = await Promise.all([
        fetch(`/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/brief`),
        fetch(`/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/images`),
        fetch(
          `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/publish`,
        ),
        fetch(
          `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/voices-check`,
        ),
      ]);
      if (!briefRes.ok) {
        const j = (await briefRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || `brief ${briefRes.status}`);
      }
      const briefJson = (await briefRes.json()) as BriefPayload;
      setMeta(briefJson);
      setEditorText(briefJson.editor_json ?? '{\n}\n');

      if (imgRes.ok) setImages((await imgRes.json()) as ImagesPayload);
      if (pubRes.ok) setPublish((await pubRes.json()) as PublishCheck);
      if (voicesRes.ok) {
        const v = (await voicesRes.json()) as {
          line?: string;
          cast_env?: { key: string; ok: boolean; env_key?: string }[];
        };
        if (v.line) setVoicesLine(v.line);
        else if (v.cast_env) {
          setVoicesLine(
            `الأصوات: ${v.cast_env
              .map((c) =>
                c.ok ? `${c.key} ✓` : `${c.key} ✗ (${c.env_key ?? ''})`,
              )
              .join(' · ')}`,
          );
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const imagesActive =
    (images?.jobs?.pending ?? 0) + (images?.jobs?.running ?? 0) > 0;

  useEffect(() => {
    if (!imagesActive) return;
    const t = window.setInterval(() => {
      void (async () => {
        const res = await fetch(
          `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/images`,
        );
        if (res.ok) setImages((await res.json()) as ImagesPayload);
      })();
    }, 2500);
    return () => window.clearInterval(t);
  }, [imagesActive, slug]);

  async function saveEditor(): Promise<boolean> {
    setSaving(true);
    setValidationError(null);
    setError(null);
    try {
      let editor: unknown;
      try {
        editor = parseEditorText(editorText);
      } catch {
        setValidationError('الـ JSON مش سليم');
        return false;
      }
      const res = await fetch(
        `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/brief`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ editor }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as BriefPayload & {
        error?: string;
      };
      if (!res.ok) {
        setValidationError(json.error || `save ${res.status}`);
        return false;
      }
      setMeta(json);
      setEditorText(json.editor_json ?? editorText);
      return true;
    } catch (e) {
      setValidationError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function reloadFromFile() {
    if (!window.confirm('هترجّع الـ brief من الملف وتلغي تعديلاتك. كمّل؟')) {
      return;
    }
    setSaving(true);
    setValidationError(null);
    try {
      const res = await fetch(
        `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/brief`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reload_from_file' }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as BriefPayload & {
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || `reload ${res.status}`);
      setMeta(json);
      setEditorText(json.editor_json ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  async function pollJob(jobId: string): Promise<JobView> {
    for (;;) {
      await new Promise((r) => setTimeout(r, 1500));
      const res = await fetch(
        `/api/v2/admin/library/jobs/${encodeURIComponent(jobId)}`,
      );
      if (!res.ok) continue;
      const json = (await res.json()) as { job: JobView };
      const progress = json.job.result?.progress;
      if (progress) setLessonProgress(progress);
      if (json.job.status === 'done' || json.job.status === 'failed') {
        return json.job;
      }
    }
  }

  async function runLessonFlow(confirmRescript: boolean) {
    let editor: unknown;
    try {
      editor = parseEditorText(editorText);
    } catch {
      setValidationError('الـ JSON مش سليم');
      return;
    }
    const res = await fetch(
      `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/lesson`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editor,
          confirm_rescript: confirmRescript,
        }),
      },
    );
    const json = (await res.json().catch(() => ({}))) as {
      error?: string;
      need_confirm?: boolean;
      message?: string;
      noop?: boolean;
      job?: JobView;
    };
    if (res.status === 409 && json.need_confirm) {
      if (window.confirm(json.message || 'هيكتب السكريبت من جديد')) {
        await runLessonFlow(true);
      }
      return;
    }
    if (!res.ok) {
      setValidationError(json.error || `lesson ${res.status}`);
      return;
    }
    if (json.noop) {
      setLessonProgress(json.message ?? 'جاهز');
      await load();
      return;
    }
    if (!json.job?.id) throw new Error('مفيش job');
    setLessonProgress(json.job.result?.progress || 'بيشتغل…');
    const done = await pollJob(json.job.id);
    if (done.status === 'failed') {
      setError(done.error || 'فشل التوليد');
    } else if (done.result?.progress) {
      setLessonProgress(done.result.progress);
    }
    await load();
    const pubRes = await fetch(
      `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/publish`,
    );
    if (pubRes.ok) setPublish((await pubRes.json()) as PublishCheck);
  }

  async function startLesson() {
    setLessonBusy(true);
    setLessonProgress('بيحفظ…');
    setError(null);
    setValidationError(null);
    try {
      await runLessonFlow(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLessonBusy(false);
    }
  }

  async function startImages(force = false) {
    setImagesBusy(true);
    setError(null);
    try {
      const ok = await saveEditor();
      if (!ok) return;
      const res = await fetch(
        `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/images`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'generate', force }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as ImagesPayload & {
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || `images ${res.status}`);
      setImages(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setImagesBusy(false);
    }
  }

  async function togglePublish() {
    if (!publish) return;
    const isPublished = meta?.episode?.status === 'published';
    if (!isPublished && !publish.ok) return;
    const action = isPublished ? 'hide' : 'publish';
    try {
      const res = await fetch(
        `/api/v2/admin/library/episodes/${encodeURIComponent(slug)}/publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || `publish ${res.status}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (loading) {
    return (
      <p
        className="text-sm text-v2-ink-muted"
        data-testid="library-episode-simple-loading"
      >
        بيحمّل…
      </p>
    );
  }

  const number = meta?.brief?.number;
  const titleAr =
    meta?.episode?.title_ar || meta?.brief?.title_ar || slug;
  const format = meta?.episode?.format ?? meta?.brief?.format;
  const level = meta?.episode?.target_level ?? meta?.brief?.target_level;
  const lines = meta?.episode?.lines ?? [];
  const warnings = meta?.episode?.warnings ?? [];
  const hook = meta?.episode?.hook_line;
  const stitch =
    (meta?.episode?.images as { stitch_url?: string } | null)?.stitch_url ??
    null;
  const costs = meta?.episode?.costs ?? {};
  const isPublished = meta?.episode?.status === 'published';
  const audioBlockReason =
    publish?.items.find((i) => i.id === 'audio' && !i.ok)?.label ??
    'الصوت ناقص';

  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4"
      data-testid="library-episode-simple-admin"
    >
      <header className="space-y-2">
        <Link
          href="/v2-admin/library"
          className="text-sm text-v2-ink-muted hover:text-v2-ink"
        >
          ← المكتبة
        </Link>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-xl font-medium text-v2-ink">
            {number != null ? arDigits(number) : '—'} · {titleAr}
          </h1>
          <span className="text-sm text-v2-ink-muted">
            {formatLabel(format)} ·{' '}
            {level != null ? LEVEL_LABEL[level] ?? arDigits(level) : '—'}
          </span>
          {hasScript ? (
            <Link
              href={`/library/${encodeURIComponent(slug)}`}
              className="text-sm text-v2-primary hover:underline"
              target="_blank"
            >
              معاينة
            </Link>
          ) : (
            <span className="text-sm text-v2-ink-muted">معاينة (بعد الدرس)</span>
          )}
        </div>
      </header>

      {error ? (
        <p className="rounded-v2-row border border-v2-line bg-v2-paper px-3 py-2 text-sm text-[var(--color-v2-danger)]">
          {error}
        </p>
      ) : null}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-sm text-v2-ink" htmlFor="library-brief-json">
            الـ brief (JSON)
          </label>
          <div className="flex items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => void saveEditor()}
              disabled={saving || lessonBusy}
              className="text-v2-primary disabled:opacity-40"
            >
              {saving ? 'بيحفظ…' : 'حفظ'}
            </button>
            <button
              type="button"
              onClick={() => void reloadFromFile()}
              disabled={saving || lessonBusy}
              className="text-v2-ink-muted hover:text-v2-ink disabled:opacity-40"
            >
              رجّع للأصل
            </button>
          </div>
        </div>
        <textarea
          id="library-brief-json"
          data-testid="library-brief-json"
          dir="ltr"
          spellCheck={false}
          rows={18}
          value={editorText}
          onChange={(e) => setEditorText(e.target.value)}
          className="w-full rounded-v2-row border border-v2-line bg-v2-paper px-3 py-2 font-mono text-xs leading-relaxed text-v2-ink"
        />
        {validationError ? (
          <p className="text-sm text-[var(--color-v2-danger)]">{validationError}</p>
        ) : null}
        <p className="text-sm text-v2-ink-muted">{voicesLine}</p>
      </section>

      <section className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="library-generate-lesson"
          disabled={lessonBusy || imagesBusy}
          onClick={() => void startLesson()}
          className="rounded-v2-chip bg-v2-action px-4 py-2 text-sm text-white disabled:opacity-40"
        >
          {lessonBusy ? '…' : 'ولّد الدرس'}
        </button>
        <button
          type="button"
          data-testid="library-generate-images"
          disabled={
            !hasScript || lessonBusy || imagesBusy || imagesActive
          }
          onClick={() => void startImages(false)}
          className="rounded-v2-chip border border-v2-line bg-v2-paper px-4 py-2 text-sm disabled:opacity-40"
        >
          {imagesBusy || imagesActive ? '…' : 'ولّد الصور'}
        </button>
        {lessonBusy || lessonProgress ? (
          <span className="text-sm text-v2-ink-muted">
            {lessonProgress ?? 'بيشتغل…'}
          </span>
        ) : null}
      </section>

      {hasScript ? (
        <section
          className="space-y-4 rounded-v2-row border border-v2-line bg-v2-paper p-4"
          data-testid="library-result-box"
        >
          <h2 className="text-base font-medium text-v2-ink">النتيجة</h2>
          <ol className="space-y-2 text-sm">
            {lines.map((line, i) => (
              <li key={i} className="border-b border-v2-line/60 pb-2 last:border-0">
                <div className="flex gap-2">
                  <span className="shrink-0 text-v2-ink-muted">
                    {hook === i ? '★ ' : ''}
                    {line.speaker ?? '?'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p dir="ltr">{line.tl}</p>
                    {line.tl_f && line.tl_f !== line.tl ? (
                      <p className="text-v2-ink-muted" dir="ltr">
                        {line.tl_f}
                      </p>
                    ) : null}
                    {line.ar ? (
                      <p className="text-v2-ink-muted">{line.ar}</p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>

          {warnings.length > 0 ? (
            <ul className="space-y-1 text-sm text-v2-attention">
              {warnings.map((w, i) => (
                <li key={i}>{w.message || w.code || 'تحذير'}</li>
              ))}
            </ul>
          ) : null}

          {stitch && !String(stitch).startsWith('stub://') ? (
            <audio controls src={stitch} className="w-full" />
          ) : stitch ? (
            <p className="text-xs text-v2-ink-muted" dir="ltr">
              audio: {stitch}
            </p>
          ) : null}

          {(images?.rows ?? []).some((r) => r.url) ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {(images?.rows ?? []).map((row) =>
                  row.url && !row.url.startsWith('stub://') ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={row.key}
                      src={row.url}
                      alt=""
                      className="h-16 w-16 rounded object-cover"
                    />
                  ) : null,
                )}
              </div>
              <button
                type="button"
                className="text-sm text-v2-ink-muted hover:text-v2-ink"
                onClick={() => {
                  if (window.confirm('هتعيد توليد كل الصور. كمّل؟')) {
                    void startImages(true);
                  }
                }}
              >
                اعمل الصور من جديد
              </button>
            </div>
          ) : null}

          <p className="text-xs text-v2-ink-muted">
            التكلفة:{' '}
            نص $
            {typeof costs.script_usd === 'number'
              ? costs.script_usd.toFixed(3)
              : '0'}
            {' · '}
            كلمات $
            {typeof costs.tokens_usd === 'number'
              ? costs.tokens_usd.toFixed(3)
              : '0'}
            {' · '}
            صور $
            {typeof costs.images_usd === 'number'
              ? costs.images_usd.toFixed(3)
              : '0'}
          </p>
        </section>
      ) : null}

      <section className="flex flex-wrap items-center gap-3 border-t border-v2-line pt-4">
        <button
          type="button"
          data-testid="library-publish-toggle"
          disabled={!isPublished && !publish?.ok}
          onClick={() => void togglePublish()}
          className="rounded-v2-chip bg-v2-primary px-4 py-2 text-sm text-white disabled:opacity-40"
        >
          {isPublished ? 'اخفي' : 'انشر'}
        </button>
        {!isPublished && !publish?.ok ? (
          <span className="text-sm text-v2-ink-muted">{audioBlockReason}</span>
        ) : null}
      </section>
    </div>
  );
}
