'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Alignment,
  Fit,
  Layout,
  RuntimeLoader,
  useRive,
  type StateMachineInput,
} from '@rive-app/react-canvas';
import {
  getChatTtsAnalyser,
  getPlayingSegment,
  getSpokenReveal,
  subscribeChatTtsSpeaking,
  subscribePlayingSegment,
  subscribeSpeakStart,
  subscribeSpokenReveal,
  type PlayingSegment,
  type SpokenRevealCursor,
} from './ttsPlayback';
import {
  getNourClipSource,
  subscribeNourClip,
  type NourClipSource,
} from './nourClipAudio';
import {
  easeMouthClosed,
  fakeMouthAt,
  mouthFromRms,
  pipelineMouthShouldTalk,
  rmsFromTimeDomain,
  smoothMouth,
} from './nourLipSync';
import { setNourAvatarHappyHandler } from './nourAvatarFlag';

const ARTBOARD = 'Tutor Avatar';
const STATE_MACHINE = 'Nour';
const RIVE_SRC = '/avatars/nour.riv';

RuntimeLoader.setWasmUrl('/avatars/rive.wasm');
RuntimeLoader.setWasmFallbackUrl('/avatars/rive_fallback.wasm');

type LipSyncMode = 'all' | 'nour-eg';

type Props = {
  /** Free chat: every pipeline voice is Nour. Practice: Egyptian lines only. */
  lipSync?: LipSyncMode;
};

export function NourAvatar({ lipSync = 'all' }: Props) {
    const [failed, setFailed] = useState(false);
    const mouthInputRef = useRef<StateMachineInput | null>(null);
    const happyInputRef = useRef<StateMachineInput | null>(null);
    const mouthValueRef = useRef(0);

    const { rive, RiveComponent } = useRive({
      src: RIVE_SRC,
      artboard: ARTBOARD,
      stateMachine: STATE_MACHINE,
      autoplay: true,
      layout: new Layout({
        fit: Fit.Cover,
        alignment: Alignment.Center,
      }),
      onLoadError: () => {
        console.warn('[NourAvatar] failed to load', RIVE_SRC);
        setFailed(true);
      },
    });

    useEffect(() => {
      setNourAvatarHappyHandler(() => {
        try {
          happyInputRef.current?.fire();
        } catch {
          /* ignore */
        }
      });
      return () => {
        setNourAvatarHappyHandler(null);
      };
    }, []);

    useEffect(() => {
      if (!rive) return;
      try {
        const inputs = rive.stateMachineInputs(STATE_MACHINE);
        if (!inputs?.length) {
          console.warn('[NourAvatar] state machine inputs missing');
          return;
        }
        mouthInputRef.current =
          inputs.find((input) => input.name === 'mouth') ?? null;
        happyInputRef.current =
          inputs.find((input) => input.name === 'happy') ?? null;
        if (mouthInputRef.current) mouthInputRef.current.value = 0;
      } catch (err) {
        console.warn('[NourAvatar] could not bind inputs', err);
      }
    }, [rive]);

    useEffect(() => {
      if (failed) return;

      let raf = 0;
      let lastTs = 0;
      let pipelineSpeaking = false;
      let playing: PlayingSegment = getPlayingSegment();
      let reveal: SpokenRevealCursor = getSpokenReveal();
      let clip: NourClipSource = getNourClipSource();
      let timeBuf = new Uint8Array(256);

      const setMouth = (value: number) => {
        mouthValueRef.current = value;
        const input = mouthInputRef.current;
        if (!input) return;
        try {
          input.value = value;
        } catch {
          mouthInputRef.current = null;
        }
      };

      const timeDomain = (analyser: AnalyserNode): Uint8Array => {
        if (timeBuf.length !== analyser.fftSize) {
          timeBuf = new Uint8Array(analyser.fftSize);
        }
        analyser.getByteTimeDomainData(
          timeBuf as unknown as Uint8Array<ArrayBuffer>,
        );
        return timeBuf;
      };

      const pipelineActive = () =>
        pipelineMouthShouldTalk({
          speaking: pipelineSpeaking,
          playing,
          reveal,
          lipSync,
        });

      const clipActive = () => clip != null;

      const shouldRun = () =>
        pipelineActive() || clipActive() || mouthValueRef.current > 0;

      const readTarget = (now: number): number => {
        if (clip?.kind === 'analyser') {
          return mouthFromRms(rmsFromTimeDomain(timeDomain(clip.analyser)));
        }
        if (clip?.kind === 'fake') {
          return fakeMouthAt(now - clip.startedAt);
        }
        if (pipelineActive()) {
          const analyser = getChatTtsAnalyser();
          if (!analyser) return 0;
          return mouthFromRms(rmsFromTimeDomain(timeDomain(analyser)));
        }
        return 0;
      };

      const tick = (now: number) => {
        raf = 0;
        const dt = lastTs ? now - lastTs : 16;
        lastTs = now;
        const talking = pipelineActive() || clipActive();
        if (talking) {
          const target = readTarget(now);
          setMouth(smoothMouth(mouthValueRef.current, target));
        } else {
          setMouth(easeMouthClosed(mouthValueRef.current, dt));
        }
        if (shouldRun()) {
          raf = requestAnimationFrame(tick);
        } else {
          lastTs = 0;
        }
      };

      const kick = () => {
        if (!raf && shouldRun()) {
          lastTs = 0;
          raf = requestAnimationFrame(tick);
        }
      };

      const unsubSpeak = subscribeChatTtsSpeaking((speaking) => {
        pipelineSpeaking = speaking;
        if (!speaking) {
          playing = null;
          reveal = null;
        }
        kick();
      });
      const unsubPlay = subscribePlayingSegment((seg) => {
        playing = seg;
        kick();
      });
      const unsubReveal = subscribeSpokenReveal((next) => {
        reveal = next;
        kick();
      });
      const unsubSpeakStart = subscribeSpeakStart(() => {
        kick();
      });
      const unsubClip = subscribeNourClip((next) => {
        clip = next;
        kick();
      });

      return () => {
        unsubSpeak();
        unsubPlay();
        unsubReveal();
        unsubSpeakStart();
        unsubClip();
        if (raf) cancelAnimationFrame(raf);
        mouthInputRef.current = null;
        setMouth(0);
      };
    }, [failed, lipSync]);

    if (failed) return null;

    return (
      <div
        className="relative w-full shrink-0 overflow-hidden bg-[var(--ft-canvas,#f7faf8)]"
        style={{ aspectRatio: '477 / 292' }}
        aria-hidden
      >
        <RiveComponent style={{ width: '100%', height: '100%' }} />
      </div>
    );
}
