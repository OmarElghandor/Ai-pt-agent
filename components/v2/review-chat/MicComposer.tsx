'use client';

import { MicAnswerComposer } from '@/components/v2/speech/MicAnswerComposer';

type Props = {
  onCantSpeak: () => void;
  onTranscript: (text: string) => void;
  disabled?: boolean;
  note?: string;
  sttPrompt?: string;
};

/** Review-chat mic — shared pipeline (22 §3). No local MediaRecorder. */
export function MicComposer({
  onCantSpeak,
  onTranscript,
  disabled,
  note,
  sttPrompt,
}: Props) {
  return (
    <div className="space-y-2">
      {note ? (
        <p className="text-center font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          {note}
        </p>
      ) : null}
      <MicAnswerComposer
        language="pt-PT"
        expectLang="pt"
        sttPrompt={sttPrompt}
        disabled={disabled}
        onTranscript={onTranscript}
        onCantSpeak={onCantSpeak}
        onPreferType={onCantSpeak}
        variant="bar"
      />
    </div>
  );
}
