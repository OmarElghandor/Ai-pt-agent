'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';

type Tab = 'situations' | 'official' | 'levels' | 'custom';

type SituationDeck = {
  day: number;
  id: string;
  title_tl: string;
  title_ar: string;
  situation_eg: string;
  card_count: number;
  imageable_count: number;
  missing_images: number;
  images_status: string;
  source: 'published' | 'bank' | 'lesson' | 'none';
  lesson_status: string | null;
  bank_status: string | null;
};

type OfficialDeck = {
  id: string;
  title_tl: string;
  title_ar: string;
  status: string;
  word_count: number;
  source_deck: string | null;
  tab?: string | null;
  key?: string | null;
  source?: string | null;
  level?: string | null;
  import_near_matches?: number;
  import_conj_flags?: number;
  missing_images: number;
  images_ready?: number;
  images_total?: number;
  blocked_images?: number;
  failed_images?: number;
  top_reasons?: Array<{ status: string; reason: string; n: number }>;
  images_status: string;
};

function isWorkOfficialDeck(d: OfficialDeck): boolean {
  return d.tab === 'work' || d.source === 'work_deck';
}

type CustomDeck = {
  id: string;
  title_tl: string;
  title_ar: string;
  visibility: string;
  status: string;
  report_count: number;
  added_count: number;
  images_status?: string;
  word_count: number;
};

function tabFromParam(v: string | null): Tab {
  if (v === 'custom') return 'custom';
  if (v === 'official') return 'official';
  if (v === 'levels') return 'levels';
  return 'situations';
}

/** Lesson image pipeline needs a lesson pack (draft OK). */
function canGenerateSituationImages(d: SituationDeck): boolean {
  return Boolean(d.lesson_status) && d.missing_images > 0;
}

function situationImagesDisabledReason(d: SituationDeck): string {
  if (!d.lesson_status) return 'no lesson — generate/open lesson first';
  if (d.missing_images === 0) return 'no missing images';
  return '';
}

function lessonStatusLabel(status: string | null): string {
  if (!status) return '—';
  return status;
}

function AdminFlashcardsInner() {
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => tabFromParam(searchParams.get('tab')));
  const [situations, setSituations] = useState<SituationDeck[]>([]);
  const [official, setOfficial] = useState<OfficialDeck[]>([]);
  const [levelsDecks, setLevelsDecks] = useState<OfficialDeck[]>([]);
  const [custom, setCustom] = useState<CustomDeck[]>([]);
  const [filter, setFilter] = useState('all');
  const [cost, setCost] = useState<{ jobs: number; quota_jobs: number } | null>(
    null,
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyDeckId, setBusyDeckId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setTab(tabFromParam(searchParams.get('tab')));
  }, [searchParams]);

  const loadSituations = useCallback(async () => {
    const res = await fetch('/api/v2/admin/situation-decks');
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const json = (await res.json()) as { decks: SituationDeck[] };
    setSituations(json.decks);
    setError(null);
  }, []);

  const loadOfficial = useCallback(async () => {
    const res = await fetch('/api/v2/admin/official-decks');
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const json = (await res.json()) as { decks: OfficialDeck[] };
    setOfficial(json.decks);
    setError(null);
  }, []);

  const loadLevels = useCallback(async () => {
    const res = await fetch('/api/v2/admin/official-decks?tab=levels');
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const json = (await res.json()) as { decks: OfficialDeck[] };
    setLevelsDecks(json.decks);
    setError(null);
  }, []);

  const loadCustom = useCallback(async () => {
    const res = await fetch(
      `/api/v2/admin/custom-decks?filter=${encodeURIComponent(filter)}`,
    );
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const json = (await res.json()) as {
      decks: CustomDeck[];
      cost: { jobs: number; quota_jobs: number };
    };
    setCustom(json.decks);
    setCost(json.cost);
    setError(null);
  }, [filter]);

  useEffect(() => {
    if (tab === 'situations') void loadSituations();
    else if (tab === 'official') void loadOfficial();
    else if (tab === 'levels') void loadLevels();
    else void loadCustom();
  }, [tab, loadSituations, loadOfficial, loadLevels, loadCustom]);

  useEffect(() => {
    setSelected(new Set());
    setMessage(null);
  }, [tab, filter]);

  const allIds = useMemo(() => {
    if (tab === 'situations') return situations.map((d) => String(d.day));
    if (tab === 'official')
      return official.filter((d) => !isWorkOfficialDeck(d)).map((d) => d.id);
    return custom.map((d) => d.id);
  }, [tab, situations, official, custom]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      if (prev.size === allIds.length) return new Set();
      return new Set(allIds);
    });
  }

  async function patchCustom(id: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/v2/admin/custom-decks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    await loadCustom();
  }

  async function generateSituationDeck(day: number) {
    const row = situations.find((d) => d.day === day);
    const hasCards =
      (row?.card_count ?? 0) > 0 || row?.bank_status === 'ready';
    if (hasCards) {
      const ok = window.confirm(
        `Day ${day}: regenerate and overwrite the existing deck?`,
      );
      if (!ok) return;
    }

    setBusyDeckId(`deck:${day}`);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(
        `/api/v2/admin/situation-decks/${day}/generate`,
        { method: 'POST' },
      );
      const json = (await res.json()) as {
        status?: string;
        source?: string;
        item_count?: number;
        message_eg?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.message_eg ?? json.error ?? (await res.text()));
        return;
      }
      if (json.status === 'generating') {
        setMessage(`Day ${day}: بنجهّز الكروت…`);
      } else {
        setMessage(
          `Day ${day}: ${json.item_count ?? 0} cards (${json.source ?? json.status})`,
        );
      }
      await loadSituations();
    } finally {
      setBusyDeckId(null);
    }
  }

  async function bulkSituationDecks() {
    const days = [...selected].map(Number).filter((n) => Number.isInteger(n));
    if (!days.length) return;
    const targets = situations.filter((d) => days.includes(d.day));
    if (!targets.length) return;

    const withExisting = targets.filter(
      (d) => d.card_count > 0 || d.bank_status === 'ready',
    ).length;
    const ok = window.confirm(
      withExisting > 0
        ? `Regenerate decks for ${targets.length} day(s)?\nWill overwrite ${withExisting} existing.`
        : `Generate decks for ${targets.length} day(s)?`,
    );
    if (!ok) return;

    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      let ready = 0;
      let failed = 0;
      for (const row of targets) {
        const res = await fetch(
          `/api/v2/admin/situation-decks/${row.day}/generate`,
          { method: 'POST' },
        );
        const json = (await res.json()) as {
          status?: string;
          message_eg?: string;
        };
        if (!res.ok || json.status === 'failed') {
          failed += 1;
          setError(
            json.message_eg ??
              `Day ${row.day} generate failed (${res.status})`,
          );
          break;
        }
        if (json.status === 'ready') ready += 1;
      }
      setMessage(
        `Regenerate decks: ready ${ready}${failed ? ` · failed ${failed}` : ''} · tried ${targets.length}`,
      );
      await loadSituations();
    } finally {
      setBusy(false);
    }
  }

  async function generateSituationImages(day: number) {
    setBusyDeckId(String(day));
    setMessage(null);
    setError(null);
    try {
      const res = await fetch('/api/v2/admin/images/generate-missing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ day }),
      });
      const json = (await res.json()) as {
        error?: string;
        message?: string;
        missing?: number;
        jobIds?: string[];
        estimate_usd?: number;
      };
      if (!res.ok) {
        setError(json.error ?? (await res.text()));
        return;
      }
      setMessage(
        json.message ??
          `Day ${day}: missing ${json.missing ?? 0} · jobs ${json.jobIds?.length ?? 0}`,
      );
      await loadSituations();
    } finally {
      setBusyDeckId(null);
    }
  }

  async function bulkSituationImages() {
    const days = [...selected].map(Number).filter((n) => Number.isInteger(n));
    if (!days.length) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const withMissing = situations.filter(
        (d) => days.includes(d.day) && canGenerateSituationImages(d),
      );
      if (!withMissing.length) {
        setMessage(
          'المحددين مفيش عندهم صور ناقصة أو مفيش درس (لازم lesson)',
        );
        return;
      }
      const totalMissing = withMissing.reduce((s, d) => s + d.missing_images, 0);
      const ok = window.confirm(
        `ولّد الصور الناقصة للمواقف؟\nناقص ${totalMissing} · ${withMissing.length} يوم`,
      );
      if (!ok) return;

      let enqueued = 0;
      for (const row of withMissing) {
        const res = await fetch('/api/v2/admin/images/generate-missing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ day: row.day }),
        });
        if (!res.ok) {
          setError(await res.text());
          break;
        }
        const json = (await res.json()) as { jobIds?: string[] };
        enqueued += json.jobIds?.length ?? 0;
      }
      setMessage(`اتعمل enqueue لـ ${enqueued} صورة عبر ${withMissing.length} يوم`);
      await loadSituations();
    } finally {
      setBusy(false);
    }
  }

  async function bulkImages(confirmOverCap = false) {
    if (tab === 'situations') {
      await bulkSituationImages();
      return;
    }
    const deck_ids =
      tab === 'official'
        ? [...selected].filter((id) => {
            const d = official.find((row) => row.id === id);
            return d ? !isWorkOfficialDeck(d) : true;
          })
        : [...selected];
    if (!deck_ids.length) {
      if (tab === 'official' && selected.size > 0) {
        setMessage('مجموعة الشغل بتولّد من صفحة صور كروت الشغل، مش من هنا.');
      }
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const previewQs = new URLSearchParams({ kind: tab });
      for (const id of deck_ids) previewQs.append('deck_id', id);
      const previewRes = await fetch(
        `/api/v2/admin/flashcards/images/bulk?${previewQs}`,
      );
      if (!previewRes.ok) {
        setError(await previewRes.text());
        return;
      }
      const preview = (await previewRes.json()) as {
        missing_count: number;
        estimate_usd: number;
      };
      const ok = window.confirm(
        `ولّد الصور للمحددين؟\nناقص ${preview.missing_count} · تقدير ~$${preview.estimate_usd.toFixed(2)}\n(${deck_ids.length} مجموعة)`,
      );
      if (!ok) return;

      const res = await fetch('/api/v2/admin/flashcards/images/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: tab,
          deck_ids,
          confirm_over_cap: confirmOverCap,
        }),
      });
      if (res.status === 409) {
        const again = window.confirm('هنتجاوز الحد اليومي للصور. تأكيد؟');
        if (again) {
          setBusy(false);
          await bulkImages(true);
          return;
        }
        return;
      }
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      const json = (await res.json()) as {
        totals: { enqueued: number; reused: number; missing_before: number };
      };
      setMessage(
        `اتعمل enqueue: ${json.totals.enqueued} · reused ${json.totals.reused} · كان ناقص ${json.totals.missing_before}`,
      );
      if (tab === 'official') await loadOfficial();
      else await loadCustom();
    } finally {
      setBusy(false);
    }
  }

  async function generateDeckImages(
    deckId: string,
    kind: 'official' | 'custom',
    confirmOverCap = false,
  ) {
    setBusyDeckId(deckId);
    setMessage(null);
    setError(null);
    try {
      if (kind === 'custom') {
        const previewRes = await fetch(
          `/api/v2/admin/custom-decks/${encodeURIComponent(deckId)}/images`,
        );
        if (!previewRes.ok) {
          setError(await previewRes.text());
          return;
        }
        const preview = (await previewRes.json()) as {
          missing_count: number;
          estimate_usd: number;
        };
        if (preview.missing_count === 0) {
          setMessage('مفيش صور ناقصة في المجموعة دي');
          return;
        }
        const ok = window.confirm(
          `ولّد الصور الناقصة؟\nناقص ${preview.missing_count} · تقدير ~$${preview.estimate_usd.toFixed(2)}`,
        );
        if (!ok) return;

        const res = await fetch(
          `/api/v2/admin/custom-decks/${encodeURIComponent(deckId)}/images`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ confirm_over_cap: confirmOverCap }),
          },
        );
        if (res.status === 409) {
          const again = window.confirm('هنتجاوز الحد اليومي للصور. تأكيد؟');
          if (again) {
            setBusyDeckId(null);
            await generateDeckImages(deckId, kind, true);
            return;
          }
          return;
        }
        if (!res.ok) {
          setError(await res.text());
          return;
        }
        const json = (await res.json()) as {
          enqueued?: number;
          reused?: number;
        };
        setMessage(
          `مجموعة ${deckId}: enqueue ${json.enqueued ?? 0} · reused ${json.reused ?? 0}`,
        );
        await loadCustom();
        return;
      }

      const previewQs = new URLSearchParams({
        kind: 'official',
        deck_id: deckId,
      });
      const previewRes = await fetch(
        `/api/v2/admin/flashcards/images/bulk?${previewQs}`,
      );
      if (!previewRes.ok) {
        setError(await previewRes.text());
        return;
      }
      const preview = (await previewRes.json()) as {
        missing_count: number;
        estimate_usd: number;
      };
      if (preview.missing_count === 0) {
        setMessage('مفيش صور ناقصة في المجموعة دي');
        return;
      }
      const ok = window.confirm(
        `ولّد الصور الناقصة؟\nناقص ${preview.missing_count} · تقدير ~$${preview.estimate_usd.toFixed(2)}`,
      );
      if (!ok) return;

      const res = await fetch(
        `/api/v2/admin/official-decks/${encodeURIComponent(deckId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'images' }),
        },
      );
      if (!res.ok) {
        setError(await res.text());
        return;
      }
      const json = (await res.json()) as {
        enqueued?: number;
        reused?: number;
        message?: string;
      };
      setMessage(
        json.message ??
          `مجموعة رسمية: enqueue ${json.enqueued ?? 0} · reused ${json.reused ?? 0}`,
      );
      await loadOfficial();
    } finally {
      setBusyDeckId(null);
    }
  }

  function switchTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState({}, '', url.toString());
  }

  const anyBusy = busy || busyDeckId != null;

  const selectedCanGenerateImages =
    tab === 'situations' &&
    situations.some(
      (d) => selected.has(String(d.day)) && canGenerateSituationImages(d),
    );

  return (
    <main className="flex flex-1 flex-col gap-5 pb-12" dir="ltr">
      <header className="space-y-1">
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
          Flashcards
        </h1>
        <p className="text-sm text-v2-ink-muted">
          Situation decks (curriculum) · official themes · learner custom decks
        </p>
        <p className="flex flex-wrap items-center gap-3 pt-1 text-sm">
          <Link
            href="/v2-admin/flashcards/work-images"
            className="text-v2-action"
          >
            صور كروت الشغل
          </Link>
          <Link
            href="/v2-admin/flashcards/levels-images"
            className="text-v2-action"
          >
            مكتبة صور المستويات
          </Link>
          <Link
            href="/v2-admin/flashcards/english-draft"
            className="text-v2-action"
          >
            English draft
          </Link>
          <button
            type="button"
            disabled={busy}
            className="rounded-md border border-v2-ink/20 px-2 py-1 text-sm disabled:opacity-50"
            onClick={() => {
              const ok = window.confirm(
                'أعد استيراد الشغل؟\nهيتكتب فوق المحتوى من JSON.\nالصور الجاهزة مش هتتمسح.',
              );
              if (!ok) return;
              void (async () => {
                setBusy(true);
                setMessage(null);
                try {
                  const res = await fetch('/api/v2/admin/work-deck/import', {
                    method: 'POST',
                  });
                  const json = await res.json().catch(() => ({}));
                  if (!res.ok) {
                    setMessage(json.error ?? `HTTP ${res.status}`);
                    return;
                  }
                  setMessage(
                    `استيراد الشغل: ${json.item_count} عنصر · جمل ${json.sentence_count} · +${json.diff?.added}/-${json.diff?.removed}/~${json.diff?.changed}`,
                  );
                  if (tab === 'official') await loadOfficial();
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            أعد استيراد الشغل
          </button>
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'situations' as const, label: 'Situations (المواقف)' },
            { id: 'levels' as const, label: 'Levels (المستويات)' },
            { id: 'official' as const, label: 'Official (مواضيع)' },
            { id: 'custom' as const, label: 'Custom (من المتعلمين)' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => switchTab(t.id)}
            className={[
              'rounded-v2-chip px-3 py-1.5 text-sm',
              tab === t.id
                ? 'bg-v2-action text-white'
                : 'bg-v2-card text-v2-ink-muted',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'levels' ? (
        <LevelsAdminPanel decks={levelsDecks} onRefresh={loadLevels} />
      ) : null}

      {tab === 'custom' && cost ? (
        <p className="text-sm text-v2-ink-muted">
          Today: {cost.quota_jobs} quota generations · {cost.jobs} jobs total
        </p>
      ) : null}

      {tab === 'custom' ? (
        <div className="flex flex-wrap gap-2">
          {['all', 'reported', 'not_promoted', 'popular'].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={[
                'rounded-v2-chip px-3 py-1 text-xs',
                filter === f
                  ? 'bg-v2-ink text-white'
                  : 'border border-v2-rule bg-v2-card text-v2-ink-muted',
              ].join(' ')}
            >
              {f}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {tab === 'situations' ? (
          <button
            type="button"
            disabled={anyBusy || selected.size === 0}
            onClick={() => void bulkSituationDecks()}
            className="rounded-v2-chip bg-v2-action px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            Regenerate decks ({selected.size})
          </button>
        ) : null}
        <button
          type="button"
          disabled={
            anyBusy ||
            selected.size === 0 ||
            (tab === 'situations' && !selectedCanGenerateImages)
          }
          title={
            tab === 'situations' && selected.size > 0 && !selectedCanGenerateImages
              ? 'Selected days have no missing images or no lesson'
              : undefined
          }
          onClick={() => void bulkImages()}
          className={[
            'rounded-v2-chip px-4 py-2 text-sm disabled:opacity-50',
            tab === 'situations' && selectedCanGenerateImages
              ? 'bg-v2-action text-white'
              : 'border border-v2-rule bg-v2-card',
          ].join(' ')}
        >
          ولّد الصور للمحددين ({selected.size})
        </button>
        {message ? (
          <span className="text-sm text-v2-ink-muted">{message}</span>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-v2-row border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {error}
        </p>
      ) : null}

      {tab === 'levels' ? null : (
      <div className="overflow-x-auto rounded-v2-row border border-v2-rule bg-v2-card">
        {tab === 'situations' ? (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-v2-rule text-left text-v2-ink-muted">
                <th className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={allIds.length > 0 && selected.size === allIds.length}
                    onChange={toggleAll}
                  />
                </th>
                <th className="px-3 py-2">day</th>
                <th className="px-3 py-2">title</th>
                <th className="px-3 py-2">lesson</th>
                <th className="px-3 py-2">source</th>
                <th className="px-3 py-2 text-right">cards</th>
                <th className="px-3 py-2">images</th>
                <th className="px-3 py-2 text-right">missing</th>
                <th className="px-3 py-2">actions</th>
              </tr>
            </thead>
            <tbody>
              {situations.map((d) => {
                const imagesOk = canGenerateSituationImages(d);
                const imagesWhy = situationImagesDisabledReason(d);
                return (
                <tr key={d.day} className="border-t border-v2-rule/60">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selected.has(String(d.day))}
                      onChange={() => toggle(String(d.day))}
                    />
                  </td>
                  <td className="px-3 py-2 font-medium">{d.day}</td>
                  <td className="px-3 py-2">
                    <div>{d.title_ar}</div>
                    <div className="text-xs text-v2-ink-muted">{d.title_tl}</div>
                    {d.situation_eg ? (
                      <div className="mt-0.5 text-xs text-v2-ink-muted">
                        {d.situation_eg}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={[
                        'rounded-v2-chip px-2 py-0.5 text-xs',
                        d.lesson_status === 'published'
                          ? 'bg-emerald-100 text-emerald-900'
                          : d.lesson_status === 'reviewed'
                            ? 'bg-sky-100 text-sky-900'
                            : d.lesson_status
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-v2-card text-v2-ink-muted border border-v2-rule',
                      ].join(' ')}
                    >
                      {lessonStatusLabel(d.lesson_status)}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div>{d.source}</div>
                    {d.bank_status ? (
                      <div className="text-xs text-v2-ink-muted">
                        bank {d.bank_status}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-right">{d.card_count}</td>
                  <td className="px-3 py-2">{d.images_status}</td>
                  <td className="px-3 py-2 text-right">{d.missing_images}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={() => void generateSituationDeck(d.day)}
                        className="rounded-v2-chip border border-v2-rule bg-v2-paper px-2 py-1 text-xs disabled:opacity-40"
                      >
                        {busyDeckId === `deck:${d.day}`
                          ? '…'
                          : d.card_count > 0 || d.bank_status === 'ready'
                            ? 'Regenerate deck'
                            : 'Generate deck'}
                      </button>
                      <button
                        type="button"
                        disabled={anyBusy || !imagesOk}
                        title={imagesOk ? undefined : imagesWhy}
                        onClick={() => void generateSituationImages(d.day)}
                        className={[
                          'rounded-v2-chip px-2 py-1 text-xs disabled:opacity-40',
                          imagesOk
                            ? 'bg-v2-action text-white'
                            : 'border border-v2-rule bg-v2-paper text-v2-ink-muted',
                        ].join(' ')}
                      >
                        {busyDeckId === String(d.day) ? '…' : 'ولّد الصور'}
                      </button>
                      <Link
                        href={`/v2-admin/lessons/${d.day}`}
                        className="text-xs underline"
                      >
                        open
                      </Link>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        ) : tab === 'official' ? (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-v2-rule text-left text-v2-ink-muted">
                <th className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={allIds.length > 0 && selected.size === allIds.length}
                    onChange={toggleAll}
                  />
                </th>
                <th className="px-3 py-2">title</th>
                <th className="px-3 py-2">tab</th>
                <th className="px-3 py-2">status</th>
                <th className="px-3 py-2 text-right">words</th>
                <th className="px-3 py-2">images</th>
                <th className="px-3 py-2 text-right">missing</th>
                <th className="px-3 py-2">actions</th>
              </tr>
            </thead>
            <tbody>
              {official.map((d) => {
                const work = isWorkOfficialDeck(d);
                const reasonHint =
                  d.top_reasons && d.top_reasons.length
                    ? d.top_reasons
                        .slice(0, 2)
                        .map((r) => `${r.status}:${r.reason}×${r.n}`)
                        .join(' · ')
                    : null;
                return (
                <tr key={d.id} className="border-t border-v2-rule/60">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selected.has(d.id)}
                      disabled={work}
                      onChange={() => {
                        if (work) return;
                        toggle(d.id);
                      }}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div>{d.title_ar}</div>
                    <div className="text-xs text-v2-ink-muted">{d.title_tl}</div>
                    {d.key ? (
                      <div className="text-xs text-v2-ink-muted">key: {d.key}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">{d.tab || '—'}</td>
                  <td className="px-3 py-2">{d.status}</td>
                  <td className="px-3 py-2 text-right">{d.word_count}</td>
                  <td className="px-3 py-2">{d.images_status}</td>
                  <td className="px-3 py-2 text-right">
                    <div>{d.missing_images}</div>
                    {(d.failed_images ?? 0) > 0 || (d.blocked_images ?? 0) > 0 ? (
                      <div className="text-xs text-v2-ink-muted">
                        fail {d.failed_images ?? 0} · blocked {d.blocked_images ?? 0}
                      </div>
                    ) : null}
                    {reasonHint ? (
                      <div
                        className="max-w-[14rem] truncate text-xs text-amber-800"
                        title={reasonHint}
                      >
                        {reasonHint}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {work ? (
                        <Link
                          href="/v2-admin/flashcards/work-images"
                          className="text-xs text-v2-action underline"
                        >
                          صور كروت الشغل
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={anyBusy || d.missing_images === 0}
                          onClick={() => void generateDeckImages(d.id, 'official')}
                          className="text-xs text-v2-action underline disabled:opacity-40"
                        >
                          {busyDeckId === d.id ? '…' : 'ولّد الصور'}
                        </button>
                      )}
                      {d.source_deck ? (
                        <Link
                          href={`/v2-admin/custom-decks/${d.source_deck}/promote`}
                          className="text-xs underline"
                        >
                          edit / promote
                        </Link>
                      ) : d.status === 'draft' ? (
                        <span className="text-xs text-v2-ink-muted">draft</span>
                      ) : null}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-v2-rule text-left text-v2-ink-muted">
                <th className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={allIds.length > 0 && selected.size === allIds.length}
                    onChange={toggleAll}
                  />
                </th>
                <th className="px-3 py-2">title</th>
                <th className="px-3 py-2">vis</th>
                <th className="px-3 py-2">status</th>
                <th className="px-3 py-2 text-right">added</th>
                <th className="px-3 py-2 text-right">reports</th>
                <th className="px-3 py-2">images</th>
                <th className="px-3 py-2 text-right">words</th>
                <th className="px-3 py-2">actions</th>
              </tr>
            </thead>
            <tbody>
              {custom.map((d) => (
                <tr key={d.id} className="border-t border-v2-rule/60">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selected.has(d.id)}
                      onChange={() => toggle(d.id)}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div>{d.title_ar}</div>
                    <div className="text-xs text-v2-ink-muted">{d.title_tl}</div>
                  </td>
                  <td className="px-3 py-2">{d.visibility}</td>
                  <td className="px-3 py-2">{d.status}</td>
                  <td className="px-3 py-2 text-right">{d.added_count}</td>
                  <td className="px-3 py-2 text-right">{d.report_count}</td>
                  <td className="px-3 py-2">{d.images_status ?? 'none'}</td>
                  <td className="px-3 py-2 text-right">{d.word_count}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={anyBusy || d.images_status === 'ready'}
                        onClick={() => void generateDeckImages(d.id, 'custom')}
                        className="text-xs text-v2-action underline disabled:opacity-40"
                      >
                        {busyDeckId === d.id ? '…' : 'ولّد الصور'}
                      </button>
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={() =>
                          void patchCustom(d.id, {
                            action: 'visibility',
                            visibility:
                              d.visibility === 'hidden' ? 'public' : 'hidden',
                          })
                        }
                        className="text-xs underline disabled:opacity-40"
                      >
                        {d.visibility === 'hidden' ? 'unhide' : 'hide'}
                      </button>
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={() => {
                          if (!window.confirm(`Delete «${d.title_ar}»?`)) return;
                          void patchCustom(d.id, { action: 'delete' });
                        }}
                        className="text-xs text-amber-800 underline disabled:opacity-40"
                      >
                        delete
                      </button>
                      {d.status === 'custom' ? (
                        <Link
                          href={`/v2-admin/custom-decks/${d.id}/promote`}
                          className="text-xs underline"
                        >
                          promote
                        </Link>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      )}
    </main>
  );
}

type DeckImageProgress = {
  ready: number;
  total: number;
  n_missing: number;
  jobs_left: number;
  busy: boolean;
};

const LEVELS_POLL_MS = 2000;

type LevelBatchStatus = 'running' | 'paused' | 'done' | null;

type LevelBatchRow = {
  level: 'A1' | 'A2' | 'B1';
  busy: boolean;
  status?: LevelBatchStatus;
  n_missing?: number;
  estimate_usd?: number;
  estimate_minutes?: number;
};

function levelIsRunning(row: LevelBatchRow | undefined | null): boolean {
  return Boolean(row?.busy) || row?.status === 'running';
}

function levelIsPaused(row: LevelBatchRow | undefined | null): boolean {
  return row?.status === 'paused';
}

/** Running or paused — cannot start a new level/deck batch. */
function levelIsHeld(row: LevelBatchRow | undefined | null): boolean {
  return levelIsRunning(row) || levelIsPaused(row);
}

async function readLevelsImagesJson<T extends Record<string, unknown>>(
  res: Response,
): Promise<T> {
  const text = await res.text();
  if (!text.trim()) {
    throw new Error(
      res.ok
        ? 'الرد فاضي من السيرفر — جرّب تاني'
        : `HTTP ${res.status} · الرد فاضي`,
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      res.ok
        ? 'الرد مش JSON صالح'
        : `HTTP ${res.status} · الرد مش JSON`,
    );
  }
}

function LevelsAdminPanel({
  decks,
  onRefresh,
}: {
  decks: OfficialDeck[];
  onRefresh: () => Promise<void>;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [watchingKeys, setWatchingKeys] = useState<string[]>([]);
  const [progressByKey, setProgressByKey] = useState<
    Record<string, DeckImageProgress>
  >({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [allStartBusy, setAllStartBusy] = useState(false);
  const [startingLevel, setStartingLevel] = useState<
    'A1' | 'A2' | 'B1' | null
  >(null);
  const [continuingLevel, setContinuingLevel] = useState<
    'A1' | 'A2' | 'B1' | null
  >(null);
  const [batchByLevel, setBatchByLevel] = useState<
    Partial<Record<'A1' | 'A2' | 'B1', LevelBatchRow>>
  >({});

  const byLevel = useMemo(() => {
    const groups: Record<string, OfficialDeck[]> = {
      A1: [],
      A2: [],
      B1: [],
    };
    for (const d of decks) {
      const lv = d.level === 'A2' || d.level === 'B1' ? d.level : 'A1';
      groups[lv]!.push(d);
    }
    return groups;
  }, [decks]);

  const anyLevelRunning = Boolean(
    levelIsRunning(batchByLevel.A1) ||
      levelIsRunning(batchByLevel.A2) ||
      levelIsRunning(batchByLevel.B1),
  );
  const anyLevelHeld = Boolean(
    levelIsHeld(batchByLevel.A1) ||
      levelIsHeld(batchByLevel.A2) ||
      levelIsHeld(batchByLevel.B1),
  );

  const loadLevelBatches = useCallback(async () => {
    const res = await fetch('/api/v2/admin/levels/images?view=batches');
    if (!res.ok) return null;
    try {
      const body = await readLevelsImagesJson<{ levels?: LevelBatchRow[] }>(res);
      const nextBatch: Partial<Record<'A1' | 'A2' | 'B1', LevelBatchRow>> = {};
      for (const row of body.levels ?? []) {
        nextBatch[row.level] = row;
      }
      setBatchByLevel(nextBatch);
      return body.levels ?? [];
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void loadLevelBatches();
  }, [loadLevelBatches, decks]);

  useEffect(() => {
    if (!anyLevelRunning) return;
    const id = window.setInterval(() => {
      void (async () => {
        const rows = await loadLevelBatches();
        if (!rows) return;
        if (!rows.some((r) => levelIsRunning(r))) {
          await onRefresh();
        }
      })();
    }, LEVELS_POLL_MS);
    return () => window.clearInterval(id);
  }, [anyLevelRunning, loadLevelBatches, onRefresh]);

  const pollDeck = useCallback(async (deckKey: string) => {
    const res = await fetch(
      `/api/v2/admin/levels/images?scope=${encodeURIComponent(deckKey)}`,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      ready?: number;
      total?: number;
      n_missing?: number;
      jobs_left?: number;
      busy?: boolean;
    };
    const ready = Number(json.ready ?? 0);
    const n_missing = Number(json.n_missing ?? 0);
    const total = Number(json.total ?? ready + n_missing);
    const progress: DeckImageProgress = {
      ready,
      total,
      n_missing,
      jobs_left: Number(json.jobs_left ?? 0),
      busy: Boolean(json.busy),
    };
    setProgressByKey((prev) => ({ ...prev, [deckKey]: progress }));
    return progress;
  }, []);

  useEffect(() => {
    if (!watchingKeys.length) return;
    const keys = [...watchingKeys];
    const id = window.setInterval(() => {
      void (async () => {
        const still: string[] = [];
        for (const key of keys) {
          const p = await pollDeck(key);
          if (p && (p.busy || p.jobs_left > 0)) still.push(key);
        }
        if (still.length === 0) {
          setWatchingKeys([]);
          setBusyKey(null);
          await onRefresh();
          await loadLevelBatches();
        } else if (still.length !== keys.length) {
          setWatchingKeys(still);
        }
      })();
    }, LEVELS_POLL_MS);
    return () => window.clearInterval(id);
  }, [watchingKeys, pollDeck, onRefresh, loadLevelBatches]);

  async function generateAllLevelImages() {
    setError(null);
    setMessage(null);
    setAllStartBusy(true);
    try {
      const rows = await loadLevelBatches();
      if (!rows) {
        setError('مقدرناش نقرأ حالة المستويات');
        return;
      }
      const idle = rows.filter((r) => !levelIsHeld(r));
      const n_missing = idle.reduce((s, r) => s + Number(r.n_missing ?? 0), 0);
      const estimate_usd = idle.reduce(
        (s, r) => s + Number(r.estimate_usd ?? 0),
        0,
      );
      const estimate_minutes = idle.reduce(
        (s, r) => s + Number(r.estimate_minutes ?? 0),
        0,
      );
      if (n_missing <= 0) {
        setMessage(
          rows.some((r) => levelIsPaused(r))
            ? 'فيه مستوى موقوف — كمّله الأول'
            : 'مفيش صور ناقصة للمستويات',
        );
        return;
      }
      const ok = window.confirm(
        `ولّد كل صور المستويات (A1 · A2 · B1) في الخلفية؟\nناقص ${n_missing} · تقريبًا $${estimate_usd.toFixed(2)} · ~${estimate_minutes} دقيقة`,
      );
      if (!ok) return;

      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start_all_levels' }),
      });
      const body = await readLevelsImagesJson<{
        message_eg?: string;
        error?: string;
        refused?: boolean;
      }>(res);
      if (res.status === 409 || body.refused) {
        setError(body.message_eg ?? body.error ?? 'فيه توليد شغال للمستويات');
        await loadLevelBatches();
        return;
      }
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setMessage(body.message_eg ?? 'اتبدأ توليد كل المستويات');
      await loadLevelBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAllStartBusy(false);
    }
  }

  async function generateLevelImages(level: 'A1' | 'A2' | 'B1') {
    setError(null);
    setMessage(null);
    setStartingLevel(level);
    try {
      const rows = await loadLevelBatches();
      if (!rows) {
        setError('مقدرناش نقرأ حالة المستويات');
        return;
      }
      const snap =
        rows.find((r) => r.level === level) ?? batchByLevel[level] ?? null;
      if (levelIsRunning(snap)) {
        setError('فيه توليد شغال للمستوى ده');
        return;
      }
      if (levelIsPaused(snap)) {
        setError('المستوى موقوف — كمّله الأول');
        return;
      }
      const n_missing = Number(snap?.n_missing ?? 0);
      const estimate_usd = Number(snap?.estimate_usd ?? 0);
      const estimate_minutes = Number(snap?.estimate_minutes ?? 0);
      if (n_missing <= 0) {
        setMessage(`مفيش صور ناقصة لـ ${level}`);
        return;
      }
      const ok = window.confirm(
        `ولّد كل صور ${level}؟\nناقص ${n_missing} · تقريبًا $${estimate_usd.toFixed(2)} · ~${estimate_minutes} دقيقة`,
      );
      if (!ok) return;

      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start_level', level }),
      });
      const body = await readLevelsImagesJson<{
        message_eg?: string;
        error?: string;
        refused?: boolean;
      }>(res);
      if (res.status === 409 || body.refused) {
        setError(body.message_eg ?? body.error ?? 'فيه توليد شغال للمستوى ده');
        await loadLevelBatches();
        return;
      }
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setMessage(body.message_eg ?? `اتبدأ توليد ${level}`);
      await loadLevelBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setStartingLevel(null);
    }
  }

  async function continueLevelImages(level: 'A1' | 'A2' | 'B1') {
    setError(null);
    setMessage(null);
    setContinuingLevel(level);
    try {
      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'continue', level }),
      });
      const body = await readLevelsImagesJson<{
        ok?: boolean;
        message_eg?: string;
        error?: string;
      }>(res);
      if (!res.ok || body.ok === false) {
        setError(body.message_eg ?? body.error ?? 'مقدرناش نكمّل');
        await loadLevelBatches();
        return;
      }
      setMessage(body.message_eg ?? `كمّلنا توليد ${level}`);
      await loadLevelBatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setContinuingLevel(null);
    }
  }

  async function generateDeckImages(d: OfficialDeck) {
    const deckKey = d.key?.trim();
    if (!deckKey) {
      setError('المجموعة مفيهاش key');
      return;
    }
    const lv = (d.level === 'A2' || d.level === 'B1' ? d.level : 'A1') as
      | 'A1'
      | 'A2'
      | 'B1';
    if (levelIsRunning(batchByLevel[lv])) {
      setError('فيه توليد شغال لكل المستوى ده — استنى يخلّص أو وقّفه من مكتبة الصور');
      return;
    }
    if (levelIsPaused(batchByLevel[lv])) {
      setError('توليد المستوى موقوف — كمّله الأول');
      return;
    }

    setError(null);
    setMessage(null);
    setBusyKey(deckKey);

    try {
      const previewRes = await fetch(
        `/api/v2/admin/levels/images?scope=${encodeURIComponent(deckKey)}`,
      );
      if (!previewRes.ok) {
        setError(await previewRes.text());
        setBusyKey(null);
        return;
      }
      const preview = (await previewRes.json()) as {
        n_missing?: number;
        estimate_usd?: number;
        estimate_minutes?: number;
        ready?: number;
        total?: number;
      };
      const n_missing = Number(preview.n_missing ?? d.missing_images ?? 0);
      if (n_missing <= 0) {
        setMessage('مفيش صور ناقصة');
        setBusyKey(null);
        return;
      }
      const estimate = Number(preview.estimate_usd ?? 0);
      const ok = window.confirm(
        `ولّد صور المجموعة؟\nناقص ${n_missing} · ≈ $${estimate.toFixed(2)}\n(${deckKey})`,
      );
      if (!ok) {
        setBusyKey(null);
        return;
      }

      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start_deck', scope: deckKey }),
      });
      const json = await readLevelsImagesJson<{
        ok?: boolean;
        refused?: boolean;
        message_eg?: string;
        error?: string;
        n_missing?: number;
        enqueued?: number;
        jobs_left?: number;
      }>(res);
      if (!res.ok || json.refused) {
        setError(json.message_eg ?? json.error ?? `HTTP ${res.status}`);
        setBusyKey(null);
        return;
      }

      setMessage(
        json.message_eg ??
          `شغال في الخلفية · ${json.enqueued ?? 0} اتضافت للطابور`,
      );
      const ready = Number(preview.ready ?? d.images_ready ?? 0);
      const total = Number(
        preview.total ?? d.images_total ?? ready + n_missing,
      );
      setProgressByKey((prev) => ({
        ...prev,
        [deckKey]: {
          ready,
          total,
          n_missing,
          jobs_left: Number(json.jobs_left ?? json.enqueued ?? n_missing),
          busy: true,
        },
      }));
      setWatchingKeys((prev) =>
        prev.includes(deckKey) ? prev : [...prev, deckKey],
      );
      await pollDeck(deckKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusyKey(null);
    }
  }

  if (!decks.length) {
    return (
      <p className="text-sm text-v2-ink-muted" dir="rtl">
        مفيش مجموعات مستويات
      </p>
    );
  }

  return (
    <section className="space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={allStartBusy || anyLevelHeld}
          onClick={() => void generateAllLevelImages()}
          className="rounded-md bg-v2-action px-3 py-1.5 text-sm text-white disabled:opacity-40"
        >
          {allStartBusy
            ? 'بيبدأ…'
            : anyLevelRunning
              ? 'توليد المستويات شغال…'
              : anyLevelHeld
                ? 'فيه مستوى موقوف…'
                : 'ولّد كل صور المستويات (خلفية)'}
        </button>
        {anyLevelRunning ? (
          <span className="text-sm text-v2-ink-muted">
            {[
              levelIsRunning(batchByLevel.A1) ? 'A1' : null,
              levelIsRunning(batchByLevel.A2) ? 'A2' : null,
              levelIsRunning(batchByLevel.B1) ? 'B1' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        ) : null}
      </div>
      {message ? (
        <p className="text-sm text-v2-ink-muted">{message}</p>
      ) : null}
      {error ? (
        <p className="text-sm text-amber-700" role="alert">
          {error}
        </p>
      ) : null}
      {(['A1', 'A2', 'B1'] as const).map((lv) => {
        const snap = batchByLevel[lv];
        const lvMissing = Number(snap?.n_missing ?? 0);
        const lvStarting = startingLevel === lv;
        const lvContinuing = continuingLevel === lv;
        const lvRunning = levelIsRunning(snap);
        const lvPaused = levelIsPaused(snap);
        const lvHeld = levelIsHeld(snap);
        const canStartLevel =
          !lvHeld && !lvStarting && !allStartBusy && lvMissing > 0;

        return (
        <div key={lv} className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-v2-ink">
              {lv}{' '}
              <span className="text-sm font-normal text-v2-ink-muted">
                ({byLevel[lv]!.length} decks)
                {lvRunning ? ' · توليد مستوى شغال' : ''}
                {lvPaused ? ' · موقوف' : ''}
              </span>
            </h2>
            {lvPaused ? (
              <button
                type="button"
                disabled={lvContinuing || allStartBusy}
                onClick={() => void continueLevelImages(lv)}
                className="rounded-md bg-v2-primary px-2.5 py-1 text-sm text-white disabled:opacity-40"
              >
                {lvContinuing ? 'بيكمّل…' : 'كمّل'}
              </button>
            ) : (
              <button
                type="button"
                disabled={!canStartLevel}
                onClick={() => void generateLevelImages(lv)}
                className="text-sm text-v2-action underline disabled:opacity-40"
              >
                {lvStarting
                  ? 'بيبدأ…'
                  : lvRunning
                    ? 'شغال…'
                    : `ولّد كل صور ${lv}`}
              </button>
            )}
          </div>
          <div className="overflow-x-auto rounded-lg border border-v2-ink/10">
            <table className="min-w-full text-left text-sm" dir="ltr">
              <thead className="bg-v2-card text-v2-ink-muted">
                <tr>
                  <th className="px-3 py-2">key</th>
                  <th className="px-3 py-2">title</th>
                  <th className="px-3 py-2">items</th>
                  <th className="px-3 py-2">import</th>
                  <th className="px-3 py-2">images</th>
                </tr>
              </thead>
              <tbody>
                {byLevel[lv]!.map((d) => {
                  const deckKey = d.key ?? '';
                  const live = deckKey ? progressByKey[deckKey] : undefined;
                  const ready = live?.ready ?? d.images_ready ?? 0;
                  const total =
                    live?.total ??
                    d.images_total ??
                    ready + (d.missing_images ?? 0);
                  const missing = live?.n_missing ?? d.missing_images ?? 0;
                  const rowBusy =
                    Boolean(live?.busy) ||
                    busyKey === deckKey ||
                    (live?.jobs_left ?? 0) > 0;
                  const statusLabel = rowBusy
                    ? `شغال… ${ready}/${total || '—'}`
                    : total > 0
                      ? `${d.images_status} · ${ready}/${total}`
                      : d.images_status;
                  const canGenerate =
                    Boolean(deckKey) && missing > 0 && !rowBusy && !lvHeld;

                  return (
                    <tr key={d.id} className="border-t border-v2-ink/5">
                      <td className="px-3 py-2 font-mono text-xs">{d.key}</td>
                      <td className="px-3 py-2">
                        <span dir="rtl">{d.title_ar}</span>
                        <span className="mx-1 text-v2-ink-muted">·</span>
                        <span dir="ltr">{d.title_tl}</span>
                      </td>
                      <td className="px-3 py-2">{d.word_count}</td>
                      <td className="px-3 py-2 text-xs text-v2-ink-muted">
                        {(d.import_near_matches ?? 0) > 0 ||
                        (d.import_conj_flags ?? 0) > 0
                          ? `near ${d.import_near_matches ?? 0} · conj ${d.import_conj_flags ?? 0}`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{statusLabel}</span>
                          {canGenerate ? (
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => void generateDeckImages(d)}
                              className="text-v2-action underline disabled:opacity-40"
                              dir="rtl"
                            >
                              ولّد
                            </button>
                          ) : null}
                          {rowBusy && busyKey === deckKey ? (
                            <span className="text-v2-ink-muted" dir="rtl">
                              …
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        );
      })}
    </section>
  );
}

export default function AdminFlashcardsPage() {
  return (
    <Suspense
      fallback={
        <main className="py-6 text-sm text-v2-ink-muted">Loading…</main>
      }
    >
      <AdminFlashcardsInner />
    </Suspense>
  );
}
