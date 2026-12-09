'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import {
  ChatCorrectionCard,
  type ChatCorrectionData,
} from './ChatCorrectionCard';
import { CorrectFixedPanel } from '@/components/v2/speech/CorrectFixedPanel';
import {
  LeaveChips,
  RepeatCard,
  TaskCard,
  type ChatBlockCompleteData,
  type ChatFixCardData,
  type ChatLeaveChipData,
  type ChatRepeatCardData,
} from './chatCards';
import { prefersReducedMotion } from '@/components/v2/convo/paceDelay';
import { subscribeChatTtsSpeaking } from './ttsPlayback';
import { useChatTurnReveal } from './useChatTurnReveal';
import { VoiceCaptions } from './VoiceCaptions';
import { VoiceOrb, type VoiceOrbMode } from './VoiceOrb';

type Props = {
  lines: ChatLine[];
  streaming?: boolean;
  autoPlay?: boolean;
  busy?: boolean;
  listening?: boolean;
  micStream?: MediaStream | null;
  task?: string | null;
  repeat?: ChatRepeatCardData | null;
  fix?: ChatFixCardData | null;
  blockComplete?: ChatBlockCompleteData | null;
  leaveChips?: ChatLeaveChipData[] | null;
  onLeaveChip?: (id: ChatLeaveChipData['id']) => void;
  correction?: ChatCorrectionData | null;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  onCardReady?: () => void;
  flushSignal?: number;
  /** Starters when empty free talk. */
  emptySlot?: ReactNode;
};

export function VoiceStage({
  lines,
  streaming,
  autoPlay,
  busy = false,
  listening = false,
  micStream = null,
  task,
  repeat,
  fix,
  blockComplete,
  leaveChips,
  onLeaveChip,
  correction,
  onToggleMeaning,
  translations,
  openMeanings,
  onCardReady,
  flushSignal = 0,
  emptySlot,
}: Props) {
  const reveal = useChatTurnReveal({
    lines,
    streaming,
    autoPlay,
    task,
    repeat,
    blockComplete,
    flushSignal,
    onCardReady,
    enabled: true,
  });

  const historyKey = !autoPlay && !streaming ? lines.map((l) => l.text).join('\n').slice(0, 80) : '';
  // History / resumed turns: show captions + cards immediately (no re-pace).
  useEffect(() => {
    if (!historyKey) return;
    reveal.flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot per history turn
  }, [historyKey]);

  const [ttsSpeaking, setTtsSpeaking] = useState(false);
  useEffect(() => subscribeChatTtsSpeaking(setTtsSpeaking), []);

  // Stage badge briefly over the orb, then hide once filler/lines start.
  const [badgeVisible, setBadgeVisible] = useState(false);
  useEffect(() => {
    if (!blockComplete || !reveal.stageShown) {
      setBadgeVisible(false);
      return;
    }
    setBadgeVisible(true);
    const ms = prefersReducedMotion() ? 600 : 1400;
    const t = setTimeout(() => setBadgeVisible(false), ms);
    return () => clearTimeout(t);
  }, [blockComplete?.stage, reveal.stageShown, blockComplete]);

  let orbMode: VoiceOrbMode = 'idle';
  if (listening) {
    orbMode = 'listening';
  } else if (ttsSpeaking) {
    orbMode = 'speaking';
  } else if (
    busy ||
    Boolean(streaming) ||
    reveal.showTyping ||
    (reveal.waitingMore && lines.length === 0) ||
    (lines.length > 0 &&
      !reveal.showCard &&
      reveal.visibleCount > 0 &&
      reveal.visibleCount < lines.length &&
      !ttsSpeaking)
  ) {
    orbMode = 'thinking';
  }

  const showCardSlot =
    reveal.showCard &&
    (Boolean(repeat) ||
      Boolean(task) ||
      Boolean(fix?.corrected_tl) ||
      Boolean(leaveChips?.length) ||
      Boolean(correction));

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3 pt-2">
      {emptySlot}

      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        <VoiceOrb
          mode={orbMode}
          micStream={micStream}
          stageBadge={
            badgeVisible && blockComplete ? blockComplete.stage : null
          }
        />

        {reveal.fillerShown && blockComplete && !badgeVisible ? (
          <p
            dir="rtl"
            className="ft-caption-in max-w-[20rem] text-center font-[family-name:var(--font-ft-ar)] text-[14px] text-[var(--ft-text-secondary)]"
          >
            {blockComplete.filler_eg}
          </p>
        ) : null}

        <VoiceCaptions
          visibleLines={reveal.visibleLines}
          spokenReveal={reveal.spokenReveal}
          revealAll={reveal.revealAll}
          onToggleMeaning={onToggleMeaning}
          translations={translations}
          openMeanings={openMeanings}
          showTyping={
            reveal.showTyping ||
            (reveal.waitingMore && reveal.visibleLines.length === 0)
          }
        />

        {showCardSlot ? (
          <div className="w-full max-w-[22rem]">
            {correction ? (
              <ChatCorrectionCard data={correction} day={1} />
            ) : null}
            {reveal.showCard && fix?.corrected_tl ? (
              <CorrectFixedPanel
                learnerText={fix.original}
                correctedTl={fix.corrected_tl}
                feedbackEg={fix.feedback_eg ?? undefined}
              />
            ) : null}
            {reveal.showCard && repeat ? (
              <RepeatCard repeat={repeat} />
            ) : reveal.showCard && task ? (
              <TaskCard task={task} />
            ) : null}
            {leaveChips &&
            leaveChips.length > 0 &&
            !streaming &&
            reveal.showCard ? (
              <LeaveChips chips={leaveChips} onLeaveChip={onLeaveChip} />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
