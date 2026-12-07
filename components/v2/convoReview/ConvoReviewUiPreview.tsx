'use client';

/**
 * Dev-only visual states for screenshots (no API / no paid models).
 * /talk/practice?preview=1&ui=first|correct|fixed|wrong|scene|end
 */
import Link from 'next/link';
import { useMemo } from 'react';
import { ChatVoiceBar } from '@/components/v2/chat/ChatVoiceBar';
import { CharacterBubble } from '@/components/v2/convo/CharacterBubble';
import { LearnerBubble } from '@/components/v2/convo/LearnerBubble';
import { CorrectFixedPanel } from '@/components/v2/speech/CorrectFixedPanel';
import { ConvoEndCard } from './ConvoEndCard';
import { ConvoNourNote } from './ConvoNourNote';
import { ConvoScenePill } from './ConvoScenePill';
import { castDisplayName, castVoice } from './castUi';

export type PreviewUi =
  | 'first'
  | 'correct'
  | 'fixed'
  | 'wrong'
  | 'scene'
  | 'end';

type Props = { ui: PreviewUi };

export function ConvoReviewUiPreview({ ui }: Props) {
  const sceneTitle =
    ui === 'scene' || ui === 'end'
      ? '🛒 السوبر ماركت'
      : '☕ الكافيه الصبح';

  const body = useMemo(() => {
    if (ui === 'end') {
      return (
        <ConvoEndCard
          peopleCount={4}
          firstTryCorrect={12}
          revisitLabels={['Obrigado', 'Queria um café']}
        />
      );
    }

    const speaker = ui === 'scene' ? 'caixa' : 'manuel';
    const line =
      ui === 'scene' ? 'Bom dia! Precisa de ajuda?' : 'Bom dia!';

    return (
      <>
        {ui === 'scene' ? (
          <div className="flex justify-center py-1">
            <ConvoScenePill label="🛒 السوبر ماركت" />
          </div>
        ) : null}

        <ConvoNourNote
          text={
            ui === 'scene'
              ? 'وصلت السوبر ماركت. الموظّف جنبك عند الفاكهة.'
              : 'دخلت الكافيه، ومانويل ورا الكاونتر. سلّم عليه.'
          }
        />

        <CharacterBubble
          tl={line}
          meaningEg="صباح الخير!"
          partnerName={castDisplayName(speaker)}
          voice={castVoice(speaker)}
        />

        {ui === 'correct' || ui === 'fixed' || ui === 'wrong' ? (
          <div className="flex flex-col items-end gap-1 self-end">
            <LearnerBubble
              tl={
                ui === 'fixed'
                  ? 'Queria um cafe'
                  : ui === 'wrong'
                    ? 'Boa noite!'
                    : 'Bom dia!'
              }
            />
            {ui === 'correct' ? (
              <span className="px-1 font-[family-name:var(--font-ft-ar)] text-xs font-semibold text-[var(--ft-sage)]">
                ✓
              </span>
            ) : null}
            {ui === 'fixed' ? (
              <span className="px-1 font-[family-name:var(--font-ft-ar)] text-xs text-[var(--ft-correction-text)]">
                قربت
              </span>
            ) : null}
          </div>
        ) : null}

        {ui === 'fixed' ? (
          <CorrectFixedPanel
            learnerText="Queria um cafe"
            correctedTl="Queria um café."
            feedbackEg="حطّيت الـ accent على café"
          />
        ) : null}

        {ui === 'wrong' ? (
          <div className="rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-2 shadow-sm">
            <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-correction-text)]">
              لسه الصبح ☀️
            </p>
          </div>
        ) : null}

        {ui === 'correct' ? (
          <ConvoNourNote text="تمام ✓" />
        ) : null}
      </>
    );
  }, [ui]);

  return (
    <div className="v2-free-talk mx-auto flex h-[100dvh] w-full max-w-[390px] flex-col overflow-hidden bg-[var(--ft-canvas,#f7faf8)]">
      <header className="relative flex items-center gap-2 border-b border-[var(--ft-border)] bg-white px-3 py-2">
        <Link
          href="/talk"
          aria-label="رجوع"
          className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ft-ink)]"
        >
          <span className="material-symbols-rounded">arrow_forward</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="font-[family-name:var(--font-ft-pt)] text-[16px] font-semibold text-[var(--ft-ink)]">
            راجع بالكلام
          </p>
          <div className="mt-0.5">
            <ConvoScenePill label={sceneTitle} />
          </div>
        </div>
      </header>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
        {body}
      </div>

      {ui !== 'end' ? (
        <div className="shrink-0 border-t border-[var(--ft-border)] bg-white px-3 pb-safe pt-2 shadow-[var(--ft-shadow-dock)]">
          <ChatVoiceBar
            busy={false}
            layout="chat"
            onSend={() => undefined}
            onHint={() => undefined}
          />
        </div>
      ) : null}
    </div>
  );
}
