'use client';

/**
 * Dev-only visual states for screenshots (no API / no paid models).
 * /talk/practice?preview=1&ui=first|correct|fixed|wrong|scene|end|gave|courtesy|fits|ltr
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AudioButton } from '@/components/v2/AudioButton';
import {
  ChatModePill,
  type ChatUiMode,
} from '@/components/v2/chat/ChatModePill';
import { ChatVoiceBar } from '@/components/v2/chat/ChatVoiceBar';
import { VoiceStage } from '@/components/v2/chat/VoiceStage';
import { CharacterBubble } from '@/components/v2/convo/CharacterBubble';
import { LearnerBubble } from '@/components/v2/convo/LearnerBubble';
import { CorrectFixedPanel } from '@/components/v2/speech/CorrectFixedPanel';
import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import { isolatePtInText } from '@/components/v2/ui/isolatePt';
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
  | 'end'
  | 'gave'
  | 'courtesy'
  | 'fits'
  | 'ltr';

type Props = { ui: PreviewUi };

export function ConvoReviewUiPreview({ ui }: Props) {
  const [uiMode, setUiMode] = useState<ChatUiMode>('voice');
  const sceneTitle =
    ui === 'scene' || ui === 'end'
      ? '🛒 السوبر ماركت'
      : '☕ الكافيه الصبح';

  const speaker = ui === 'scene' ? 'caixa' : 'manuel';
  const characterTl =
    ui === 'fits'
      ? 'Pronto, aqui tem o café!'
      : ui === 'ltr'
        ? 'Então, quanto é?'
        : ui === 'scene'
          ? 'Bom dia! Precisa de ajuda?'
          : 'Bom dia!';
  const nourText =
    ui === 'scene'
      ? 'وصلت السوبر ماركت. الموظّف جنبك عند الفاكهة.'
      : ui === 'correct'
        ? 'تمام — مانويل رد عليك، وبيسألك عايز إيه.'
        : ui === 'ltr'
          ? 'مانويل سألك: Então, quanto é? رد عليه بالحساب.'
          : 'دخلت الكافيه، ومانويل ورا الكاونتر. سلّم عليه.';

  const voiceLines = useMemo((): ChatLine[] => {
    return [
      {
        kind: 'eg',
        spans: [{ kind: 'eg', text: nourText }],
        text: nourText,
      },
      {
        kind: 'pt',
        spans: [{ kind: 'pt', text: characterTl }],
        text: characterTl,
        ptVoiceId: castVoice(speaker),
      },
    ];
  }, [nourText, characterTl, speaker]);

  const voiceFix =
    ui === 'fixed'
      ? {
          original: 'Queria uma café',
          corrected_tl: 'Queria um café, por favor.',
          feedback_eg: 'um مش uma عشان café مذكر',
        }
      : ui === 'gave'
        ? {
            original: 'Obrigado',
            corrected_tl: 'Só isto, obrigado.',
          }
        : null;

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

    return (
      <>
        {ui === 'scene' ? (
          <div className="flex justify-center py-1">
            <ConvoScenePill label="🛒 السوبر ماركت" />
          </div>
        ) : null}

        <ConvoNourNote text={nourText} />

        <CharacterBubble
          tl={characterTl}
          meaningEg="صباح الخير!"
          partnerName={castDisplayName(speaker)}
          voice={castVoice(speaker)}
        />

        {ui === 'correct' ||
        ui === 'fixed' ||
        ui === 'wrong' ||
        ui === 'gave' ||
        ui === 'courtesy' ||
        ui === 'fits' ||
        ui === 'ltr' ? (
          <div className="flex w-fit min-w-[9rem] max-w-[85%] shrink-0 flex-col items-end gap-1 self-end">
            <LearnerBubble
              tl={
                ui === 'fixed'
                  ? 'Queria uma café'
                  : ui === 'wrong'
                    ? 'Boa noite!'
                    : ui === 'gave'
                      ? 'Obrigado'
                      : ui === 'courtesy'
                        ? 'Queria um galão'
                        : ui === 'fits'
                          ? 'Obrigado'
                          : ui === 'ltr'
                            ? 'é conta ?'
                            : 'Bom dia!'
              }
            />
            {ui === 'correct' ||
            ui === 'courtesy' ||
            ui === 'fits' ||
            ui === 'fixed' ? (
              <span className="px-1 font-[family-name:var(--font-ft-ar)] text-xs font-semibold text-[var(--ft-sage)]">
                ✓
              </span>
            ) : null}
          </div>
        ) : null}

        {ui === 'courtesy' ? (
          <div
            className="mx-0 rounded-2xl border border-[var(--ft-border)] bg-white/80 px-3 py-2"
            dir="rtl"
          >
            <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]">
              {isolatePtInText('ممكن تزوّد por favor عشان تبقى أشيك')}
            </p>
          </div>
        ) : null}

        {ui === 'fixed' ? (
          <CorrectFixedPanel
            learnerText="Queria uma café"
            correctedTl="Queria um café, por favor."
            feedbackEg="um مش uma عشان café مذكر"
            highlightWords={['um']}
            onRepeat={() => undefined}
          />
        ) : null}

        {ui === 'gave' ? (
          <CorrectFixedPanel
            learnerText="Obrigado"
            correctedTl="Só isto, obrigado."
            highlightWords={['Só', 'isto']}
            onRepeat={() => undefined}
          />
        ) : null}

        {ui === 'fits' ? (
          <div
            className="flex items-start gap-2 rounded-2xl border border-[var(--ft-sage)]/25 bg-[var(--ft-success-soft)] px-3 py-2"
            dir="rtl"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]">
                وكمان ممكن تقول:
              </p>
              <p
                className="font-[family-name:var(--font-ft-pt)] text-[15px] font-semibold text-[var(--ft-ink)]"
                dir="ltr"
              >
                Gosto de café.
              </p>
            </div>
            <AudioButton text="Gosto de café." label="اسمع" size="chip" />
          </div>
        ) : null}

        {ui === 'wrong' ? (
          <div
            className="rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-2 shadow-sm"
            dir="rtl"
          >
            <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-correction-text)]">
              لسه الصبح ☀️
            </p>
          </div>
        ) : null}
      </>
    );
  }, [ui, nourText, characterTl, speaker]);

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

      {ui !== 'end' ? (
        <div className="flex justify-center px-3 pt-2 pb-1">
          <ChatModePill mode={uiMode} onChange={setUiMode} />
        </div>
      ) : null}

      {ui === 'end' ? (
        <div className="flex flex-1 flex-col overflow-y-auto px-3 py-3">
          {body}
        </div>
      ) : uiMode === 'voice' ? (
        <>
          <VoiceStage
            lines={voiceLines}
            autoPlay={false}
            fix={voiceFix}
            translations={{ [characterTl]: 'صباح الخير!' }}
            openMeanings={{}}
          />
          {ui === 'wrong' ? (
            <div
              className="mx-3 mb-1 rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-2 shadow-sm"
              dir="rtl"
            >
              <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-correction-text)]">
                لسه الصبح ☀️
              </p>
            </div>
          ) : null}
          {ui === 'courtesy' ? (
            <div
              className="mx-3 mb-1 rounded-2xl border border-[var(--ft-border)] bg-white/80 px-3 py-2"
              dir="rtl"
            >
              <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]">
                {isolatePtInText('ممكن تزوّد por favor عشان تبقى أشيك')}
              </p>
            </div>
          ) : null}
          {ui === 'fits' ? (
            <div
              className="mx-3 mb-1 flex items-start gap-2 rounded-2xl border border-[var(--ft-sage)]/25 bg-[var(--ft-success-soft)] px-3 py-2"
              dir="rtl"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]">
                  وكمان ممكن تقول:
                </p>
                <p
                  className="font-[family-name:var(--font-ft-pt)] text-[15px] font-semibold text-[var(--ft-ink)]"
                  dir="ltr"
                >
                  Gosto de café.
                </p>
              </div>
              <AudioButton text="Gosto de café." label="اسمع" size="chip" />
            </div>
          ) : null}
        </>
      ) : (
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
          {body}
        </div>
      )}

      {ui !== 'end' ? (
        <ChatVoiceBar
          busy={false}
          layout={uiMode}
          onSend={() => undefined}
          onHint={() => undefined}
        />
      ) : null}
    </div>
  );
}
