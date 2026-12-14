'use client';

import { useState } from 'react';
import { AudioButton } from '@/components/v2/AudioButton';
import { RichText } from '@/components/v2/RichText';
import { MicAnswerComposer } from '@/components/v2/speech/MicAnswerComposer';
import { itemTargetText } from '@/lib/v2/render/speechTarget';
import { asRt, promptRecord, type QuestionViewProps } from './types';

/** Speaking / read_aloud — STT → server scorer (22 / SP3). */
export function SpeakQuestion({
  question,
  items,
  graded,
  onGrade,
  draftText = '',
  onDraftText,
}: QuestionViewProps) {
  const type = String(question.type ?? '');
  const isReadAloud = type === 'read_aloud';
  const isReply = type === 'reply_speak' || type === 'say_it';
  const [writeMode, setWriteMode] = useState(false);

  const accepted = Array.isArray(question.accepted)
    ? (question.accepted as string[])
    : [];
  const model = accepted[0] ?? '';
  const testedId = Array.isArray(question.tests)
    ? String(question.tests[0] ?? '')
    : '';
  const tested = testedId ? items.get(testedId) : undefined;
  const prompt = promptRecord(question.prompt);
  const promptRt = asRt(question.prompt);
  const audioRef =
    typeof prompt?.audio_ref === 'string' ? prompt.audio_ref : null;
  const promptAudio = audioRef
    ? itemTargetText(items.get(audioRef) ?? undefined)
    : null;

  function submit(text: string, input_mode: 'spoken' | 'typed') {
    if (graded || !onGrade || !text.trim()) return;
    onGrade({
      optionIndex: -1,
      correct: false,
      meta: { text: text.trim(), input_mode, skip_srs: false },
    });
  }

  const arCueSegs = promptRt?.filter((s) => s.lang === 'ar') ?? [];
  const testedMeaning =
    tested && 'ar' in tested && typeof tested.ar === 'string'
      ? tested.ar.trim()
      : '';
  const showArFallback =
    type === 'say_it' && !arCueSegs.length && Boolean(testedMeaning);

  const title = isReadAloud
    ? 'اقرا الجملة بصوت عالي'
    : isReply
      ? 'رد عليها وعرف نفسك'
      : 'قول الجملة';

  if (writeMode) {
    return (
      <div className="space-y-4">
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-lg font-bold text-v2-primary">
          اكتب الرد
        </h2>
        <input
          type="text"
          dir="ltr"
          value={draftText}
          disabled={graded}
          onChange={(e) => onDraftText?.(e.target.value)}
          className="w-full rounded-v2-row border border-v2-rule bg-white px-3 py-3"
          placeholder="…"
        />
        {!graded ? (
          <button
            type="button"
            disabled={!draftText.trim()}
            onClick={() => submit(draftText, 'typed')}
            className="w-full rounded-v2-pill bg-v2-action py-3 font-[family-name:var(--font-v2-arabic)] font-semibold text-white disabled:opacity-40"
          >
            تأكيد
          </button>
        ) : null}
      </div>
    );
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
            اضغط على المايك وانطق بوضوح
          </p>
        )}
        {showArFallback && promptRt ? (
          <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
            اكتب بالبرتغالي: {testedMeaning}
          </p>
        ) : null}
      </div>

      {promptAudio ? (
        <div className="rounded-v2-card bg-v2-card p-4 shadow-[var(--shadow-v2-soft)]">
          <p className="mb-2 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
            سؤال
          </p>
          <AudioButton text={promptAudio} lang="pt" label="اسمع" />
          <p className="mt-2 text-lg" dir="ltr">
            «{promptAudio}»
          </p>
        </div>
      ) : null}

      {(isReadAloud || model) && (
        <div
          className="rounded-v2-card bg-v2-card p-4 text-center shadow-[var(--shadow-v2-soft)]"
          dir="ltr"
        >
          <p className="font-[family-name:var(--font-v2-display)] text-2xl text-v2-primary">
            {model || itemTargetText(tested)}
          </p>
          {model ? (
            <div className="mt-3 flex justify-center">
              <AudioButton text={model} lang="pt" label="اسمعها الأول" />
            </div>
          ) : null}
        </div>
      )}

      {!graded ? (
        <MicAnswerComposer
          language="pt-PT"
          expectLang="pt"
          variant="circle"
          onTranscript={(t) => submit(t, 'spoken')}
          onCantSpeak={() => setWriteMode(true)}
          onPreferType={() => setWriteMode(true)}
        />
      ) : null}
    </div>
  );
}
