'use client';

import { useCallback, useRef, useState } from 'react';
import {
  ARABIC_COACH_EG,
  MIN_SPEECH_DURATION_MS,
  PEAK_SILENCE_THRESHOLD,
  UNCLEAR_COACH_EG,
  classifySpeechResult,
  type SpeechExpectLang,
} from '@/lib/v2/speech';

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg',
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t));
}

export type SpeechTranscribeResult =
  | { ok: true; text: string }
  | {
      ok: false;
      kind: 'unclear' | 'arabic' | 'error';
      message: string;
    };

export type StopAndTranscribeOpts = {
  prompt?: string;
  /** Default: pt when language is pt*, else any. */
  expectLang?: SpeechExpectLang;
};

export function useMicRecorder(opts?: { language?: string }) {
  const language = opts?.language;
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef<number>(0);
  const peakLevelRef = useRef<number>(0);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopLevelMonitor = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    analyserRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  const startLevelMonitor = useCallback(
    (stream: MediaStream) => {
      stopLevelMonitor();
      peakLevelRef.current = 0;
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new Ctx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyserRef.current = analyser;
        const data = new Uint8Array(analyser.fftSize);

        const tick = () => {
          const a = analyserRef.current;
          if (!a) return;
          a.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i++) {
            const d = Math.abs((data[i] ?? 128) - 128);
            if (d > peak) peak = d;
          }
          if (peak > peakLevelRef.current) peakLevelRef.current = peak;
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Analyser optional — duration + transcript still classify.
      }
    },
    [stopLevelMonitor],
  );

  const cleanupStream = useCallback(() => {
    stopLevelMonitor();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    mediaRef.current = null;
    chunksRef.current = [];
  }, [stopLevelMonitor]);

  const cancel = useCallback(() => {
    const rec = mediaRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.ondataavailable = null;
        rec.onstop = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    cleanupStream();
    setRecording(false);
    setTranscribing(false);
    setError(null);
  }, [cleanupStream]);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mediaRef.current = recorder;
      startedAtRef.current = Date.now();
      peakLevelRef.current = 0;
      startLevelMonitor(stream);
      recorder.start(250);
      setRecording(true);
    } catch (err) {
      console.error('[mic]', err);
      setError('مفيش إذن للمايك. افتح الإعدادات وفعّل المايكروفون.');
      cleanupStream();
      setRecording(false);
    }
  }, [cleanupStream, startLevelMonitor]);

  const stopAndGetBlob = useCallback(async (): Promise<{
    blob: Blob | null;
    durationMs: number;
    peakLevel: number;
  }> => {
    const recorder = mediaRef.current;
    const durationMs = Math.max(0, Date.now() - startedAtRef.current);
    const peakLevel = peakLevelRef.current;
    stopLevelMonitor();

    if (!recorder || recorder.state === 'inactive') {
      setRecording(false);
      return { blob: null, durationMs, peakLevel };
    }

    setRecording(false);
    setError(null);

    return new Promise((resolve) => {
      recorder.onstop = () => {
        const type = recorder.mimeType || 'audio/webm';
        const data = new Blob(chunksRef.current, { type });
        cleanupStream();
        resolve({
          blob: data.size > 0 ? data : null,
          durationMs,
          peakLevel,
        });
      };
      try {
        recorder.stop();
      } catch {
        cleanupStream();
        resolve({ blob: null, durationMs, peakLevel });
      }
    });
  }, [cleanupStream, stopLevelMonitor]);

  const resolveExpectLang = useCallback(
    (override?: SpeechExpectLang): SpeechExpectLang => {
      if (override) return override;
      const lang = (language ?? '').toLowerCase();
      if (!lang) return 'any';
      if (lang.startsWith('pt')) return 'pt';
      if (lang.startsWith('ar')) return 'ar';
      return 'any';
    },
    [language],
  );

  const stopAndTranscribeDetailed = useCallback(
    async (opts?: StopAndTranscribeOpts): Promise<SpeechTranscribeResult> => {
      setTranscribing(true);
      const { blob, durationMs, peakLevel } = await stopAndGetBlob();

      const expectLang = resolveExpectLang(opts?.expectLang);

      // Short / silent before STT — save a Whisper call.
      if (durationMs < MIN_SPEECH_DURATION_MS) {
        setTranscribing(false);
        const message = UNCLEAR_COACH_EG;
        setError(message);
        return { ok: false, kind: 'unclear', message };
      }
      if (peakLevel < PEAK_SILENCE_THRESHOLD) {
        setTranscribing(false);
        const message = UNCLEAR_COACH_EG;
        setError(message);
        return { ok: false, kind: 'unclear', message };
      }

      if (!blob) {
        setTranscribing(false);
        const message = UNCLEAR_COACH_EG;
        setError(message);
        return { ok: false, kind: 'unclear', message };
      }

      try {
        const form = new FormData();
        const ext = blob.type.includes('mp4') ? 'm4a' : 'webm';
        form.append('file', blob, `speech.${ext}`);
        if (language) form.append('language', language);
        const prompt = opts?.prompt?.trim();
        if (prompt) form.append('prompt', prompt.slice(0, 800));

        const res = await fetch('/api/stt', { method: 'POST', body: form });
        const data = (await res.json()) as { text?: string; error?: string };

        if (!res.ok) {
          const message = data.error || 'فشل تحويل الصوت لنص.';
          setError(message);
          setTranscribing(false);
          return { ok: false, kind: 'error', message };
        }

        const text = data.text?.trim() ?? '';
        const classified = classifySpeechResult({
          durationMs,
          peakLevel,
          transcript: text,
          expectLang,
        });

        if (classified.kind === 'unclear') {
          setTranscribing(false);
          setError(UNCLEAR_COACH_EG);
          return { ok: false, kind: 'unclear', message: UNCLEAR_COACH_EG };
        }
        if (classified.kind === 'arabic') {
          setTranscribing(false);
          setError(ARABIC_COACH_EG);
          return { ok: false, kind: 'arabic', message: ARABIC_COACH_EG };
        }

        setTranscribing(false);
        setError(null);
        return { ok: true, text };
      } catch (err) {
        console.error('[stt]', err);
        const message = 'حصل خطأ في التحويل. حاول تاني.';
        setError(message);
        setTranscribing(false);
        return { ok: false, kind: 'error', message };
      }
    },
    [language, resolveExpectLang, stopAndGetBlob],
  );

  /** Legacy string API — null on unclear / arabic / error. */
  const stopAndTranscribe = useCallback(
    async (opts?: StopAndTranscribeOpts): Promise<string | null> => {
      const result = await stopAndTranscribeDetailed(opts);
      return result.ok ? result.text : null;
    },
    [stopAndTranscribeDetailed],
  );

  const toggle = useCallback(async (): Promise<string | null> => {
    if (recording) {
      return stopAndTranscribe();
    }
    if (transcribing) return null;
    await start();
    return null;
  }, [recording, transcribing, start, stopAndTranscribe]);

  const getStream = useCallback((): MediaStream | null => {
    return streamRef.current;
  }, []);

  return {
    recording,
    transcribing,
    error,
    setError,
    start,
    stopAndGetBlob: async (): Promise<Blob | null> => {
      const { blob } = await stopAndGetBlob();
      return blob;
    },
    stopAndTranscribe,
    stopAndTranscribeDetailed,
    toggle,
    cancel,
    /** Live mic stream while recording (for analyser / orb). */
    getStream,
  };
}
