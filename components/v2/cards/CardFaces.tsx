'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { AudioButton } from '@/components/v2/AudioButton';
import { Icon } from '@/components/v2/Icon';
import { DemoImageGenerate } from '@/components/v2/DemoImageGenerate';
import { ImageSlot } from '@/components/v2/ImageSlot';
import { PrimaryButton } from '@/components/v2/PrimaryButton';
import { ReportErrorButton } from '@/components/v2/ReportErrorButton';
import {
  lemmaDuplicatesSentence,
  sameText,
  shouldShowCardExample,
} from '@/components/v2/cards/cardFacesHelpers';
import { SceneImageRegenerate } from '@/components/v2/cards/SceneImageRegenerate';
import { TargetWord } from '@/components/v2/cards/TargetWord';
import { VerbPoster } from '@/components/v2/cards/VerbPoster';
import { cloudinaryDisplayUrl } from '@/lib/v2/images/cloudinaryUrl';
import type { CardFacePayload } from '@/lib/v2/decks';

export {
  lemmaDuplicatesSentence,
  sameText,
  shouldShowCardExample,
} from '@/components/v2/cards/cardFacesHelpers';

function HighlightedTl(opts: {
  tl: string;
  highlight: string;
  blank?: boolean;
  className?: string;
}): ReactNode {
  const { tl, highlight, blank, className } = opts;
  if (blank) {
    return (
      <span
        dir="ltr"
        className={className}
        style={{ unicodeBidi: 'isolate' }}
      >
        {tl}
      </span>
    );
  }
  const full = tl.includes('______')
    ? tl.replace('______', highlight)
    : tl;
  if (!highlight || !full.includes(highlight)) {
    return (
      <span
        dir="ltr"
        className={className}
        style={{ unicodeBidi: 'isolate' }}
      >
        {full}
      </span>
    );
  }
  return (
    <span
      dir="ltr"
      className={className}
      style={{ unicodeBidi: 'isolate' }}
    >
      {full.split(highlight).map((part, i, arr) => (
        <span key={`${i}-${part.slice(0, 8)}`}>
          {part}
          {i < arr.length - 1 ? (
            <span className="text-v2-primary">{highlight}</span>
          ) : null}
        </span>
      ))}
    </span>
  );
}

function LevelsTenseTable({
  rows,
}: {
  rows: Array<{ person: string; tl: string; used: boolean }>;
}) {
  const label: Record<string, string> = {
    eu: 'eu',
    tu: 'tu',
    ele: 'ele/ela',
    nos: 'nós',
    eles: 'vocês',
  };
  return (
    <div
      dir="ltr"
      className="mx-auto mt-2 grid max-w-sm grid-cols-2 gap-x-3 gap-y-1 text-center font-[family-name:var(--font-v2-target)] text-xs"
      style={{ unicodeBidi: 'isolate' }}
    >
      {rows.map((r) => (
        <p
          key={r.person}
          className={
            r.used ? 'font-semibold text-v2-primary' : 'text-v2-ink-muted'
          }
        >
          <span className="text-[10px] uppercase opacity-70">
            {label[r.person] ?? r.person}
          </span>{' '}
          {r.tl}
        </p>
      ))}
    </div>
  );
}

function ConjMiniTable({
  table,
  person,
  tense,
}: {
  table: NonNullable<NonNullable<CardFacePayload['sentence']>['conj_table']>;
  person?: string;
  tense?: string;
}) {
  const tenseKey = tense === 'pret' ? 'perfeito' : 'presente';
  const personKey =
    person === 'nós' || person === 'nos'
      ? 'nós'
      : person === 'ele' || person === 'ela'
        ? 'ele'
        : 'eu';
  const cell = (
    tenseRow: 'presente' | 'perfeito',
    p: 'eu' | 'nós' | 'ele',
    value: string | undefined,
  ) => {
    const marked = tenseRow === tenseKey && p === personKey;
    return (
      <span
        className={
          marked
            ? 'font-semibold text-v2-primary'
            : 'text-v2-ink-muted'
        }
      >
        {value ?? '—'}
      </span>
    );
  };

  return (
    <div
      dir="ltr"
      className="mx-auto mt-2 grid max-w-xs grid-cols-3 gap-1 text-center font-[family-name:var(--font-v2-target)] text-xs"
      style={{ unicodeBidi: 'isolate' }}
    >
      <span />
      <span className="text-v2-ink-muted">eu</span>
      <span className="text-v2-ink-muted">nós</span>
      <span className="text-v2-ink-muted">pres.</span>
      {cell('presente', 'eu', table.presente.eu)}
      {cell('presente', 'nós', table.presente.nós)}
      <span className="text-v2-ink-muted">perf.</span>
      {cell('perfeito', 'eu', table.perfeito.eu)}
      {cell('perfeito', 'nós', table.perfeito.nós)}
    </div>
  );
}

export function FrontFace({
  face,
  showHint,
  onFlip,
  onHint,
}: {
  face: CardFacePayload | null;
  showHint: boolean;
  onFlip: () => void;
  onHint: () => void;
}) {
  if (!face) {
    return (
      <p className="m-auto font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
        الكارت ناقص بيانات.
      </p>
    );
  }

  const sentence = face.sentence;
  const audioText = sentence?.blank
    ? sentence.tl.replace('______', sentence.highlight)
    : sentence?.tl ?? face.tl;

  if (sentence) {
    return (
      <div className="flex min-h-[60dvh] flex-1 flex-col">
        <div className="flex flex-col items-center gap-4 pt-2">
          {face.image_url ? (
            <div className="w-full max-w-sm">
              <ImageSlot variant="flashcard" src={face.image_url} />
            </div>
          ) : null}
          <p className="max-w-full px-2 text-center font-[family-name:var(--font-v2-target)] text-2xl font-semibold leading-snug text-v2-ink">
            <HighlightedTl
              tl={sentence.tl}
              highlight={sentence.highlight}
              blank={sentence.blank}
            />
          </p>
          <AudioButton
            text={audioText}
            cacheKey={face.audio_sentence_key}
            showSlow
            label="اسمع"
          />
          {sentence.blank ? (
            <p
              dir="rtl"
              className="max-w-full px-2 text-center font-[family-name:var(--font-v2-arabic)] text-lg text-v2-ink-muted"
            >
              {sentence.ar}
            </p>
          ) : null}
        </div>
        <div className="mt-auto flex w-full flex-col items-center gap-3 pb-1 pt-8">
          <p className="text-center font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            فاكر معناها؟ قولها في سرّك واقلب
          </p>
          <PrimaryButton className="w-full" onClick={onFlip}>
            اقلب
          </PrimaryButton>
          {showHint ? (
            <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-action">
              استخدمت تلميح
            </p>
          ) : face.hint_tl ? (
            <button
              type="button"
              onClick={onHint}
              className="min-h-11 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary"
            >
              محتاج تلميح؟
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[60dvh] flex-1 flex-col">
      <div className="flex flex-[0_0_33%] flex-col items-center justify-start gap-5 pt-6">
        <TargetWord tl={face.tl} gender={face.gender} size="xl" />
        <AudioButton
          text={audioText}
          cacheKey={face.audio_word_key}
          showSlow
          label="اسمع"
        />
        {showHint && face.hint_tl ? (
          <p
            dir="ltr"
            className="max-w-full rounded-v2-row bg-v2-note/40 px-4 py-3 text-center font-[family-name:var(--font-v2-target)] text-xl font-semibold text-v2-primary"
            style={{ unicodeBidi: 'isolate' }}
          >
            {face.hint_tl}
          </p>
        ) : null}
      </div>
      <div className="mt-auto flex w-full flex-col items-center gap-3 pb-1 pt-8">
        <p className="text-center font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          فاكر معناها؟ قولها في سرّك واقلب
        </p>
        <PrimaryButton className="w-full" onClick={onFlip}>
          اقلب
        </PrimaryButton>
        {!showHint && face.hint_tl ? (
          <button
            type="button"
            onClick={onHint}
            className="min-h-11 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary"
          >
            محتاج تلميح؟
          </button>
        ) : showHint ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-action">
            استخدمت تلميح
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function BackFace({
  face,
  hintUsed,
  day,
  deckId,
  isAdmin = false,
}: {
  face: CardFacePayload | null;
  hintUsed: boolean;
  /** Lesson day for admin image generate / report. Null hides those (custom decks). */
  day: number | null;
  /** Custom/official deck id for wrong-picture reports. */
  deckId?: string;
  /** Admin-only scene.* regenerate on work/levels cards. */
  isAdmin?: boolean;
}) {
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [picMsg, setPicMsg] = useState<string | null>(null);
  useEffect(() => {
    setImgSrc(face?.image_url ?? null);
    setPicMsg(null);
  }, [face?.item_id, face?.image_url]);
  if (!face) return null;

  async function reportWrongPicture() {
    if (!deckId || !face) return;
    const bare = deckId.replace(/^(custom|official):/, '');
    try {
      const res = await fetch(
        `/api/v2/custom-decks/${encodeURIComponent(bare)}/report`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: 'wrong_picture',
            item_id: face.item_id,
          }),
        },
      );
      if (!res.ok) throw new Error('report');
      setPicMsg('شكراً، بلّغنا عن الصورة');
    } catch {
      setPicMsg('ما قدرناش نبلّغ دلوقتي');
    }
  }

  const sentence = face.sentence;

  if (sentence) {
    const mainTl = sentence.tl.includes('______')
      ? sentence.tl.replace('______', sentence.highlight)
      : sentence.tl;
    const headword = (face.lemma || '').trim();
    const isVerb = face.kind === 'verb' || Boolean(sentence.verb_line);
    const other = sentence.other_sentence;
    // Phrase frames («Como se diz …») must not reprint under the sentence.
    const showHeadword =
      Boolean(headword) &&
      !lemmaDuplicatesSentence(headword, mainTl) &&
      !lemmaDuplicatesSentence(headword, sentence.tl);
    const showMeaning =
      Boolean(face.ar?.trim()) &&
      !sameText(face.ar, sentence.ar) &&
      !lemmaDuplicatesSentence(face.ar, sentence.ar);
    const showEgNote =
      Boolean(face.context_eg?.trim()) &&
      !sameText(face.context_eg, sentence.ar) &&
      !sameText(face.context_eg, face.ar) &&
      !lemmaDuplicatesSentence(face.context_eg, sentence.ar);

    return (
      <div className="flex h-auto flex-col gap-4">
        {/* Answer reveal: picture + main sentence (once) + speaker. */}
        <div className="flex flex-col items-center gap-3">
          <div className="relative w-full">
            <ImageSlot variant="flashcard" src={imgSrc} />
            {day != null ? (
              <DemoImageGenerate
                body={{ kind: 'item', day, item_id: face.item_id }}
                label={imgSrc ? 'Regenerate' : 'Generate'}
                onReady={(url) =>
                  setImgSrc(
                    cloudinaryDisplayUrl(url, { aspect: '4:3', width: 600 }),
                  )
                }
              />
            ) : null}
            {day == null &&
            isAdmin &&
            sentence.image_key?.startsWith('scene.') ? (
              <SceneImageRegenerate
                enabled
                imageKey={sentence.image_key}
                scene={mainTl}
                meaning_en={
                  sentence.image_key
                    .replace(/^scene\./, '')
                    .replace(/_/g, ' ') || undefined
                }
                person={sentence.person ?? null}
                onReady={(url) => setImgSrc(url)}
              />
            ) : null}
          </div>
          <div
            className="flex max-w-full items-center justify-center gap-2 px-2"
            dir="ltr"
          >
            <AudioButton
              text={mainTl}
              cacheKey={face.audio_sentence_key}
              size="chip"
              label={`نطق ${mainTl}`}
            />
            <p className="min-w-0 text-center font-[family-name:var(--font-v2-target)] text-xl font-semibold leading-snug text-v2-ink">
              <HighlightedTl tl={mainTl} highlight={sentence.highlight} />
            </p>
          </div>
        </div>

        {/* 1. Sentence Arabic once */}
        <p className="text-center font-[family-name:var(--font-v2-arabic)] text-lg text-v2-ink">
          {sentence.ar}
        </p>

        {/* 2. Word block — skip when headword would duplicate the sentence */}
        {isVerb && showHeadword ? (
          <div className="space-y-1 text-center">
            <div
              className="flex items-center justify-center gap-2"
              dir="ltr"
            >
              <AudioButton
                text={headword}
                cacheKey={face.audio_word_key}
                size="chip"
                label={`نطق ${headword}`}
              />
              <p
                className="font-[family-name:var(--font-v2-target)] text-2xl font-bold text-v2-primary"
                style={{ unicodeBidi: 'isolate' }}
              >
                {headword}
              </p>
            </div>
            {showMeaning ? (
              <p className="font-[family-name:var(--font-v2-arabic)] text-base text-v2-ink">
                {face.ar}
              </p>
            ) : null}
            {sentence.verb_line ? (
              <p
                dir="ltr"
                className="pt-1 font-[family-name:var(--font-v2-target)] text-sm text-v2-ink-muted"
                style={{ unicodeBidi: 'isolate' }}
              >
                {sentence.verb_line}
              </p>
            ) : null}
            {sentence.conj_table ? (
              <ConjMiniTable
                table={sentence.conj_table}
                person={sentence.person}
                tense={sentence.tense}
              />
            ) : null}
            {!sentence.conj_table && sentence.tense_table?.length ? (
              <LevelsTenseTable rows={sentence.tense_table} />
            ) : null}
          </div>
        ) : !isVerb && (showHeadword || showMeaning) ? (
          <div className="space-y-1 text-center">
            {showHeadword ? (
              <div
                className="flex items-center justify-center gap-2"
                dir="ltr"
              >
                <AudioButton
                  text={headword}
                  cacheKey={face.audio_word_key}
                  size="chip"
                  label={`نطق ${headword}`}
                />
                <TargetWord
                  tl={headword}
                  gender={face.gender}
                  size="lg"
                  nounTone="ink"
                />
              </div>
            ) : null}
            {showMeaning ? (
              <p className="font-[family-name:var(--font-v2-arabic)] text-base text-v2-ink">
                {face.ar}
              </p>
            ) : null}
          </div>
        ) : null}

        {/* 3. eg_note once — skip if it repeats sentence/item Arabic */}
        {showEgNote ? (
          <p className="text-center font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            {face.context_eg}
          </p>
        ) : null}

        {/* 4. مثال تاني — other sentence */}
        {other ? (
          <div className="flex flex-col gap-1.5 rounded-v2-row bg-v2-paper-deep/50 px-3 py-3">
            <p className="font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-ink-muted">
              مثال تاني
            </p>
            <div className="flex items-start gap-2" dir="ltr">
              <AudioButton
                text={other.tl}
                size="chip"
                label={`نطق ${other.tl}`}
              />
              <p className="min-w-0 flex-1 text-start font-[family-name:var(--font-v2-target)] text-sm text-v2-ink">
                <HighlightedTl tl={other.tl} highlight={other.highlight} />
              </p>
            </div>
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
              {other.ar}
            </p>
          </div>
        ) : null}

        {hintUsed ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-action">
            استخدمت تلميح · التقييم مقفول على صعب أو متوسط
          </p>
        ) : null}

        {day != null ? (
          <ReportErrorButton day={day} itemId={face.item_id} label="فيه غلط" />
        ) : null}
        {day == null && deckId && imgSrc ? (
          <button
            type="button"
            onClick={() => void reportWrongPicture()}
            className="min-h-11 self-start font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted underline"
          >
            الصورة غلط
          </button>
        ) : null}
        {picMsg ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
            {picMsg}
          </p>
        ) : null}
      </div>
    );
  }

  const showWordMeta = face.kind === 'word' && Boolean(face.plural);
  const showExample = shouldShowCardExample(face);

  return (
    <div className="flex h-auto flex-col gap-4">
      <div className="space-y-1 text-center">
        <TargetWord
          tl={face.tl}
          gender={face.gender}
          size="lg"
          nounTone="ink"
        />
        {face.ar ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-xl text-v2-ink">
            {face.ar}
          </p>
        ) : null}
        {hintUsed ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-action">
            استخدمت تلميح · التقييم مقفول على صعب أو متوسط
          </p>
        ) : null}
      </div>

      <div className="relative">
        <ImageSlot variant="flashcard" src={imgSrc} />
        {day != null ? (
          <DemoImageGenerate
            body={{ kind: 'item', day, item_id: face.item_id }}
            label={imgSrc ? 'Regenerate' : 'Generate'}
            onReady={(url) =>
              setImgSrc(
                cloudinaryDisplayUrl(url, { aspect: '4:3', width: 600 }),
              )
            }
          />
        ) : null}
      </div>

      {face.kind === 'verb' && face.conjugation ? (
        <VerbPoster
          lemma={face.lemma ?? face.tl}
          verbClass={face.verbClass}
          rows={face.conjugation}
        />
      ) : null}

      {showWordMeta || showExample ? (
        <div className="flex flex-col gap-3">
          {face.plural ? (
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
              الجمع:{' '}
              <span
                dir="ltr"
                className="font-[family-name:var(--font-v2-target)] font-semibold text-v2-ink"
                style={{ unicodeBidi: 'isolate' }}
              >
                {face.plural}
              </span>
            </p>
          ) : null}
          {showExample ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2" dir="ltr">
                <AudioButton text={face.example!} label={`نطق ${face.example}`} />
                <p
                  className="min-w-0 font-[family-name:var(--font-v2-target)] text-sm text-v2-ink"
                  style={{ unicodeBidi: 'isolate' }}
                >
                  {face.example}
                </p>
              </div>
              {face.example_ar ? (
                <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                  {face.example_ar}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {face.kind === 'phrase' ? <PhraseBack face={face} /> : null}

      {day != null ? (
        <ReportErrorButton day={day} itemId={face.item_id} label="فيه غلط" />
      ) : null}

      {day == null && deckId && imgSrc ? (
        <button
          type="button"
          onClick={() => void reportWrongPicture()}
          className="min-h-11 self-start font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted underline"
        >
          الصورة غلط
        </button>
      ) : null}
      {picMsg ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          {picMsg}
        </p>
      ) : null}
    </div>
  );
}

function PhraseBack({ face }: { face: CardFacePayload }) {
  const heard = face.role === 'heard';
  const hasSaidContext = Boolean(face.context_eg || face.replies_to_tl);
  const hasVariation = Boolean(face.variation_tl);
  if (!heard && !hasSaidContext && !hasVariation) return null;

  return (
    <div className="flex flex-col gap-2">
      {heard ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
          هتسمعها
        </p>
      ) : (
        <>
          {face.context_eg ? (
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
              امتى تقولها: {face.context_eg}
            </p>
          ) : null}
          {face.replies_to_tl ? (
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
              هتسمع:{' '}
              <span
                dir="ltr"
                className="font-[family-name:var(--font-v2-target)] font-semibold text-v2-primary"
                style={{ unicodeBidi: 'isolate' }}
              >
                {face.replies_to_tl}
              </span>
            </p>
          ) : null}
        </>
      )}
      {face.variation_tl ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
          شكل تاني:{' '}
          <span
            dir="ltr"
            className="font-[family-name:var(--font-v2-target)] font-semibold text-v2-primary"
            style={{ unicodeBidi: 'isolate' }}
          >
            {face.variation_tl}
          </span>
        </p>
      ) : null}
    </div>
  );
}

export function RateBtn({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-11 flex-col items-center justify-center rounded-xl bg-v2-paper-deep py-3 text-v2-primary disabled:opacity-40"
    >
      <Icon name={icon} size={24} />
      <span className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
        {label}
      </span>
    </button>
  );
}
