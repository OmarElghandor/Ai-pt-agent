'use client';

import { useMemo } from 'react';
import { AudioButton } from '@/components/v2/AudioButton';
import { RichText } from '@/components/v2/RichText';
import { gradeAcceptedOpen } from '@/lib/v2/answers/match';
import {
  itemTargetText,
  numberValueSpeech,
} from '@/lib/v2/render/speechTarget';
import {
  asRt,
  itemImageUrl,
  promptRecord,
  type QuestionViewProps,
} from './types';

const ACCENTS = ['á', 'à', 'â', 'ã', 'é', 'ê', 'í', 'ó', 'ô', 'õ', 'ú', 'ç'];

/** Dictation / translate / describe image — 12c-q04 / q05. */
export function WriteQuestion({
  question,
  items,
  graded,
  draftText = '',
  onDraftText,
  onGrade,
}: QuestionViewProps) {
  const type = String(question.type ?? '');
  const isDescribe = type === 'describe_image_write';
  const isDictation = type === 'dictation' || type === 'dictation_digits';
  const prompt = promptRecord(question.prompt);
  const promptRt = asRt(question.prompt);
  const audioRef =
    typeof prompt?.audio_ref === 'string' ? prompt.audio_ref : null;
  const audioItem = audioRef ? items.get(audioRef) : undefined;
  const audioText =
    (audioRef ? numberValueSpeech(audioRef, items) : null) ||
    itemTargetText(audioItem ?? undefined);
  const testedId = Array.isArray(question.tests)
    ? String(question.tests[0] ?? '')
    : '';
  const setIdFromRef = testedId.includes('#')
    ? testedId.slice(0, testedId.indexOf('#'))
    : testedId;
  const tested =
    (testedId ? items.get(testedId) : undefined) ??
    (setIdFromRef ? items.get(setIdFromRef) : undefined);
  const imageUrl = itemImageUrl(tested);

  const accepted = Array.isArray(question.accepted)
    ? (question.accepted as string[])
    : [];
  const writeGrade = gradeAcceptedOpen(draftText, accepted);
  const model = writeGrade.canonical || accepted[0] || '';

  const wordBank = useMemo(() => {
    if (!isDescribe) return [] as string[];
    const bank: string[] = [];
    if (tested && 'tl' in tested && typeof tested.tl === 'string') {
      bank.push(...tested.tl.split(/\s+/).filter(Boolean).slice(0, 4));
    }
    for (const [, item] of items) {
      if (item.id === testedId) continue;
      if (item.type !== 'word' && item.type !== 'phrase') continue;
      const tl = itemTargetText(item);
      if (tl && !bank.includes(tl)) bank.push(tl);
      if (bank.length >= 6) break;
    }
    return bank.slice(0, 6);
  }, [isDescribe, items, tested, testedId]);

  const title =
    type === 'dictation_digits'
      ? 'اسمع واكتب الرقم'
      : isDictation
        ? 'اسمع واكتب اللي سمعته'
        : isDescribe
          ? 'اكتب جملة واحدة عن الصورة'
          : 'اكتب بالبرتغالي';
  const isFillBlank = type === 'fill_blank_write';
  const hintText =
    typeof (question as { hint?: unknown }).hint === 'string'
      ? String((question as unknown as { hint: string }).hint)
      : '';
  const arCueSegs = promptRt?.filter((s) => s.lang === 'ar') ?? [];
  const testedMeaning =
    tested && 'ar' in tested && typeof tested.ar === 'string'
      ? tested.ar.trim()
      : '';
  const showArFallback =
    (type === 'translate_write' || type === 'say_it') &&
    !arCueSegs.length &&
    Boolean(testedMeaning);

  function submit() {
    if (graded || !onGrade || !draftText.trim()) return;
    const result = gradeAcceptedOpen(draftText, accepted);
    onGrade({
      optionIndex: -1,
      correct: result.correct,
      meta: { text: draftText.trim() },
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-lg font-bold text-v2-primary">
          {title}
        </h2>
        {promptRt ? (
          <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            <RichText segments={promptRt} />
          </p>
        ) : showArFallback ? (
          <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
            اكتب بالبرتغالي: {testedMeaning}
          </p>
        ) : (
          <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            {isDictation
              ? 'ركز في نطق الحروف والتشكيل الصوتي البرتغالي'
              : isDescribe
                ? 'استخدم الكلمات المساعدة لو حبيت'
                : null}
          </p>
        )}
        {showArFallback && promptRt ? (
          <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
            اكتب بالبرتغالي: {testedMeaning}
          </p>
        ) : null}
        {isFillBlank && hintText ? (
          <p className="mt-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            تلميح: {hintText}
          </p>
        ) : null}
      </div>

      {isDictation && audioText ? (
        <div className="rounded-v2-card bg-v2-paper-deep px-4 py-3">
          <AudioButton text={audioText} lang="pt" label="اسمع" showSlow />
        </div>
      ) : null}

      {isDescribe && imageUrl ? (
        <div className="overflow-hidden rounded-v2-card bg-v2-card shadow-[var(--shadow-v2-soft)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt="" className="h-40 w-full object-cover" />
        </div>
      ) : null}

      {wordBank.length ? (
        <div>
          <p className="mb-2 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
            بنك الكلمات المساعدة:
          </p>
          <div className="flex flex-wrap gap-2" dir="ltr">
            {wordBank.map((w) => (
              <button
                key={w}
                type="button"
                disabled={graded}
                onClick={() =>
                  onDraftText?.(
                    draftText ? `${draftText.trim()} ${w}` : w,
                  )
                }
                className="rounded-v2-chip border border-v2-rule bg-white px-2.5 py-1 text-sm"
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <p className="mb-1 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          الجملة بالبرتغالية:
        </p>
        <input
          type="text"
          dir="ltr"
          value={draftText}
          disabled={graded}
          onChange={(e) => onDraftText?.(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
          className="w-full rounded-v2-row border border-v2-rule bg-white px-3 py-3 text-base"
          placeholder="…"
          autoCapitalize="off"
          autoCorrect="off"
        />
        <div className="mt-2 flex flex-wrap gap-1" dir="ltr">
          {ACCENTS.map((ch) => (
            <button
              key={ch}
              type="button"
              disabled={graded}
              onClick={() => onDraftText?.(draftText + ch)}
              className="rounded border border-v2-rule bg-white px-2 py-1 text-sm"
            >
              {ch}
            </button>
          ))}
          {!graded && draftText ? (
            <button
              type="button"
              onClick={() => onDraftText?.('')}
              className="ms-auto font-[family-name:var(--font-v2-arabic)] text-xs text-v2-action"
            >
              مسح
            </button>
          ) : null}
        </div>
      </div>

      {!graded ? (
        <button
          type="button"
          disabled={!draftText.trim()}
          onClick={submit}
          className="flex w-full items-center justify-center rounded-v2-pill bg-v2-action py-3 font-[family-name:var(--font-v2-arabic)] font-semibold text-white disabled:opacity-40"
        >
          تأكيد الإجابة
        </button>
      ) : (
        <div className="rounded-v2-row bg-v2-paper-deep px-3 py-3 font-[family-name:var(--font-v2-arabic)] text-sm">
          {writeGrade.correct && writeGrade.accent_only ? (
            <div className="space-y-1 rounded-v2-row border border-v2-warning/40 bg-v2-warning-panel px-3 py-2 text-v2-warning-text">
              <p>تمام — خلّي بالك من التشكيل</p>
              <p className="font-[family-name:var(--font-v2-target)]" dir="ltr">
                {model}
              </p>
              <p className="text-xs">الفرق في التشكيل بس</p>
            </div>
          ) : writeGrade.correct ? (
            <p className="text-v2-success">صح!</p>
          ) : (
            <p className="text-v2-attention" dir="ltr">
              الإجابة: {model}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
