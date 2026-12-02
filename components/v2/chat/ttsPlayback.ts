import { NOUR_OMNI_SPEAKER, NOUR_PT_VOICE } from '@/lib/v2/chat/voices';
import type { ChatSentenceLang } from '@/lib/v2/chat/parsePtSpans';
import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';

type SpeakingListener = (speaking: boolean) => void;

let audioEl: HTMLAudioElement | null = null;
let audioCtx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let mediaSource: MediaElementAudioSourceNode | null = null;
let objectUrl: string | null = null;
let speaking = false;
const speakingListeners = new Set<SpeakingListener>();
let playToken = 0;

function notifySpeaking(next: boolean) {
  if (speaking === next) return;
  speaking = next;
  for (const cb of speakingListeners) cb(next);
}

function ensureAudioGraph(): {
  audio: HTMLAudioElement;
  analyser: AnalyserNode;
} | null {
  if (typeof window === 'undefined') return null;
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.crossOrigin = 'anonymous';
    audioEl.preload = 'auto';
  }
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    try {
      mediaSource = audioCtx.createMediaElementSource(audioEl);
      mediaSource.connect(analyser);
      analyser.connect(audioCtx.destination);
    } catch {
      /* already connected */
    }
  }
  if (!analyser) return null;
  return { audio: audioEl, analyser };
}

export function subscribeChatTtsSpeaking(cb: SpeakingListener): () => void {
  speakingListeners.add(cb);
  cb(speaking);
  return () => {
    speakingListeners.delete(cb);
  };
}

export function isChatTtsSpeaking(): boolean {
  return speaking;
}

export function getChatTtsAnalyser(): AnalyserNode | null {
  return ensureAudioGraph()?.analyser ?? null;
}

export function stopChatTts(): void {
  playToken += 1;
  if (audioEl) {
    try {
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
    } catch {
      /* ignore */
    }
  }
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  notifySpeaking(false);
}

async function fetchBlob(
  text: string,
  lang: ChatSentenceLang,
): Promise<Blob | null> {
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        lang === 'eg'
          ? { text, lang: 'ar', speaker: NOUR_OMNI_SPEAKER }
          : { text, lang: 'pt', voice: NOUR_PT_VOICE },
      ),
    });
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

/** Play one TTS clip through the shared element (analyser + barge-in stop). */
export async function playChatTts(
  text: string,
  lang: ChatSentenceLang,
): Promise<void> {
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { audio, analyser: _a } = graph;
  void _a;
  if (audioCtx?.state === 'suspended') {
    try {
      await audioCtx.resume();
    } catch {
      /* ignore */
    }
  }

  const blob = await fetchBlob(text, lang);
  if (!blob) return;

  const token = ++playToken;
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  objectUrl = URL.createObjectURL(blob);
  audio.src = objectUrl;
  notifySpeaking(true);

  try {
    await audio.play();
  } catch {
    notifySpeaking(false);
    return;
  }

  await new Promise<void>((resolve) => {
    const done = () => {
      audio.removeEventListener('ended', done);
      audio.removeEventListener('error', done);
      resolve();
    };
    audio.addEventListener('ended', done);
    audio.addEventListener('error', done);
  });

  if (token === playToken) {
    notifySpeaking(false);
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  }
}

export async function playChatLineAudio(line: ChatLine): Promise<void> {
  for (const span of line.spans) {
    const t = span.text.trim();
    if (!t) continue;
    if (span.kind === 'pt') {
      await playChatTts(t, 'tl');
    } else {
      await playChatTts(t, 'eg');
    }
  }
}

export function playStageSound(): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.value = 0.04;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.stop(ctx.currentTime + 0.2);
    window.setTimeout(() => void ctx.close(), 250);
  } catch {
    /* ignore */
  }
}
