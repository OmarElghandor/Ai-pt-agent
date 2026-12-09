'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioButton } from '@/components/v2/AudioButton';
import { Icon } from '@/components/v2/Icon';
import { ImageSlot } from '@/components/v2/ImageSlot';
import { PrimaryButton } from '@/components/v2/PrimaryButton';
import { RichText } from '@/components/v2/RichText';
import { ScreenLoading } from '@/components/v2/ScreenLoading';
import { TargetWord } from '@/components/v2/cards/TargetWord';
import { apiQuery, cardsHref } from '@/components/v2/cards/href';
import { toArDigits } from '@/lib/v2/formatAr';
import type { DeckDetail } from '@/lib/v2/decks';

const STATUS_LABEL: Record<DeckDetail['items'][number]['status'], string> = {
  new: 'جديد',
  reviewing: 'بيتراجع',
  weak: 'بتغلط فيه',
  graduated: 'اتخرّج ✓',
};

export function DeckDetailView({
  deckId,
  dayOverride,
  group,
}: {
  deckId: string;
  dayOverride: number | null;
  /** Official/work deck group filter (listing → review). */
  group?: string;
}) {
  const [deck, setDeck] = useState<DeckDetail | null>(null);
  const [todayIds, setTodayIds] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const generateStarted = useRef(false);

  const loadDeck = useCallback(async () => {
    const sp = new URLSearchParams();
    const base = apiQuery(dayOverride);
    if (base.startsWith('?')) {
      new URLSearchParams(base.slice(1)).forEach((v, k) => sp.set(k, v));
    }
    if (group) sp.set('group', group);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    const res = await fetch(
      `/api/v2/decks/${encodeURIComponent(deckId)}${qs}`,
    );
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()) as DeckDetail;
  }, [deckId, dayOverride, group]);

  const generateDeck = useCallback(async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch(
        `/api/v2/decks/${encodeURIComponent(deckId)}/generate`,
        { method: 'POST' },
      );
      const body = (await res.json().catch(() => null)) as {
        status?: string;
        message_eg?: string;
      } | null;
      if (!res.ok || body?.status === 'failed') {
        setGenError(body?.message_eg ?? 'ما قدرناش نجهّز الكروت دلوقتي');
        return;
      }
      if (body?.status === 'generating') {
        await new Promise((r) => setTimeout(r, 2000));
        const retry = await fetch(
          `/api/v2/decks/${encodeURIComponent(deckId)}/generate`,
          { method: 'POST' },
        );
        const retryBody = (await retry.json().catch(() => null)) as {
          status?: string;
          message_eg?: string;
        } | null;
        if (!retry.ok || retryBody?.status === 'failed') {
          setGenError(retryBody?.message_eg ?? 'ما قدرناش نجهّز الكروت دلوقتي');
          return;
        }
      }
      const data = await loadDeck();
      setDeck(data);
      if (data.needs_generate || data.total === 0) {
        setGenError('ما قدرناش نجهّز الكروت دلوقتي');
      }
    } catch {
      setGenError('ما قدرناش نجهّز الكروت دلوقتي');
    } finally {
      setGenerating(false);
    }
  }, [deckId, loadDeck]);

  useEffect(() => {
    generateStarted.current = false;
    setGenError(null);
    setGenerating(false);
    let cancelled = false;
    (async () => {
      try {
        const data = await loadDeck();
        if (cancelled) return;
        setDeck(data);
        if (
          data.kind === 'situation' &&
          (data.needs_generate || data.total === 0) &&
          !generateStarted.current
        ) {
          generateStarted.current = true;
          await generateDeck();
        }
      } catch {
        if (!cancelled) setError('failed');
      }
    })();
    (async () => {
      try {
        const res = await fetch(`/api/v2/cards/today${apiQuery(dayOverride)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { cards?: { item_id: string }[] };
        if (!cancelled) {
          setTodayIds(new Set((data.cards ?? []).map((c) => c.item_id)));
        }
      } catch {
        if (!cancelled) setTodayIds(new Set());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deckId, dayOverride, loadDeck, generateDeck]);

  if (error) {
    return (
      <p className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
        الموقف مش موجود.
      </p>
    );
  }
  if (!deck) {
    return <ScreenLoading label="بنحمّل…" />;
  }
  if (generating || (deck.needs_generate && !genError)) {
    return (
      <main className="flex flex-1 flex-col pb-8">
        <header className="flex items-center gap-2 px-0 pt-0">
          <Link
            href={cardsHref('/cards', dayOverride)}
            aria-label="رجوع"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-v2-primary"
          >
            <Icon name="arrow_forward" size={24} />
          </Link>
          <h1 className="truncate font-[family-name:var(--font-v2-target)] text-lg font-semibold text-v2-primary">
            <RichText
              segments={[{ text: deck.title_tl, lang: 'tl', bold: true }]}
            />
          </h1>
        </header>
        <ScreenLoading className="!min-h-0 flex-1" label="بنجهّز الكروت…" />
      </main>
    );
  }
  if (genError && (deck.needs_generate || deck.total === 0)) {
    return (
      <main className="flex flex-1 flex-col gap-4 pb-8">
        <header className="flex items-center gap-2">
          <Link
            href={cardsHref('/cards', dayOverride)}
            aria-label="رجوع"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-v2-primary"
          >
            <Icon name="arrow_forward" size={24} />
          </Link>
          <h1 className="truncate font-[family-name:var(--font-v2-target)] text-lg font-semibold text-v2-primary">
            <RichText
              segments={[{ text: deck.title_tl, lang: 'tl', bold: true }]}
            />
          </h1>
        </header>
        <p className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
          {genError}
        </p>
        <PrimaryButton
          type="button"
          className="w-full"
          disabled={busy || generating}
          onClick={() => {
            generateStarted.current = true;
            void generateDeck();
          }}
        >
          جرّب تاني
        </PrimaryButton>
      </main>
    );
  }

  const detail = deck;
  const isUgC = detail.kind === 'custom' || detail.kind === 'official';
  const bareId = detail.id.replace(/^(custom|official):/, '');
  const reviewLabel =
    detail.kind === 'verb'
      ? 'راجع الفعل ده'
      : detail.kind === 'weak'
        ? 'راجعهم'
        : isUgC
          ? 'راجع المجموعة دي'
          : 'راجع الموقف ده بس';

  async function addDeck() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v2/custom-decks/${encodeURIComponent(bareId)}/add`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deck_kind: detail.kind === 'official' ? 'official' : 'custom',
          }),
        },
      );
      if (!res.ok) throw new Error('add');
      setDeck({ ...detail, added: true });
      setMsg('اتضاف لمجموعاتي');
    } catch {
      setMsg('ما قدرناش نضيف المجموعة');
    } finally {
      setBusy(false);
    }
  }

  async function reportDeck() {
    if (busy || detail.kind !== 'custom') return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v2/custom-decks/${encodeURIComponent(bareId)}/report`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: 'wrong_word' }),
        },
      );
      if (!res.ok) throw new Error('report');
      setMsg('شكراً، بلّغنا عن المجموعة');
    } catch {
      setMsg('ما قدرناش نبلّغ دلوقتي');
    } finally {
      setBusy(false);
    }
  }

  async function resetDeckProgress() {
    if (busy) return;
    const ok = window.confirm(
      'هترجع كل كروت المجموعة دي جديد عندك من الأول. لو كلمة موجودة في مجموعة تانية عندك، هتتصفر هناك كمان. المجموعة نفسها مش هتتغيّر، ومش هيتأثر حد تاني.',
    );
    if (!ok) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(
        `/api/v2/decks/${encodeURIComponent(deckId)}/reset${apiQuery(dayOverride)}`,
        { method: 'POST' },
      );
      if (!res.ok) throw new Error('reset');
      const data = await loadDeck();
      setDeck(data);
      setMsg('اتصفّرت المجموعة · تقدّر تبدأ من الأول');
    } catch {
      setMsg('ما قدرناش نصفر المجموعة دلوقتي');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-1 flex-col gap-6 pb-8">
      <header className="flex items-center gap-2">
        <Link
          href={cardsHref('/cards', dayOverride)}
          aria-label="رجوع"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-v2-primary"
        >
          <Icon name="arrow_forward" size={24} />
        </Link>
        <div className="min-w-0">
          <h1 className="truncate font-[family-name:var(--font-v2-target)] text-lg font-semibold text-v2-primary">
            <RichText segments={[{ text: deck.title_tl, lang: 'tl', bold: true }]} />
          </h1>
          {deck.group_title_ar ? (
            <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
              {deck.group_title_ar}
            </p>
          ) : null}
          {deck.day ? (
            <p className="mt-1 text-xs text-v2-ink-muted">
              <RichText
                segments={[
                  { text: `Dia ${deck.day}`, lang: 'tl' },
                  ...(deck.situation_eg
                    ? [
                        { text: ' · ', lang: 'tl' as const },
                        { text: deck.situation_eg, lang: 'eg' as const },
                      ]
                    : []),
                ]}
              />
            </p>
          ) : null}
        </div>
      </header>

      <ImageSlot variant="cover" />

      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label="الكل" value={deck.total} />
        <Stat
          label="النهارده"
          value={
            todayIds
              ? deck.items.filter((row) => todayIds.has(row.item_id)).length
              : deck.today
          }
        />
        <Stat label="اتخرّج" value={deck.graduated} />
      </div>

      {isUgC && !deck.added ? (
        <PrimaryButton
          type="button"
          className="w-full"
          disabled={busy}
          onClick={() => void addDeck()}
        >
          ضيفه
        </PrimaryButton>
      ) : null}

      <PrimaryButton
        href={cardsHref('/cards/review', dayOverride, {
          deck: deckId,
          group: group || deck.group,
        })}
        className="w-full"
      >
        {reviewLabel}
      </PrimaryButton>

      <button
        type="button"
        disabled={busy}
        onClick={() => void resetDeckProgress()}
        className="min-h-11 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted underline"
      >
        ابدأ المجموعة من الأول
      </button>

      {msg ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          {msg}
        </p>
      ) : null}

      {deck.reportable ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void reportDeck()}
          className="min-h-11 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted underline"
        >
          بلّغ عن المجموعة دي
        </button>
      ) : null}

      <ul className="flex flex-col gap-2">
        {deck.items.map((row) => (
          <li
            key={row.item_id}
            className="flex items-center gap-3 rounded-v2-row bg-v2-card px-4 py-3 shadow-[var(--shadow-v2-soft)]"
          >
            <AudioButton text={row.tl} size="chip" label={`نطق ${row.tl}`} />
            <Link
              href={cardsHref('/cards/review', dayOverride, {
                item: row.item_id,
              })}
              className="min-w-0 flex-1"
            >
              <TargetWord tl={row.tl} gender={row.gender} />
            </Link>
            <span className="shrink-0 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
              {STATUS_LABEL[row.status]}
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-v2-row bg-v2-card px-2 py-3 shadow-[var(--shadow-v2-soft)]">
      <p className="font-[family-name:var(--font-v2-target)] text-xl font-bold text-v2-primary">
        {toArDigits(value)}
      </p>
      <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
        {label}
      </p>
    </div>
  );
}
