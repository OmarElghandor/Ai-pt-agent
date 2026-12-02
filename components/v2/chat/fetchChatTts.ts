import type { ChatSentenceLang } from '@/lib/v2/chat/parsePtSpans';
import { NOUR_OMNI_SPEAKER, NOUR_PT_VOICE } from '@/lib/v2/chat/voices';
import { playChatTts as playTracked } from './ttsPlayback';

export async function fetchChatTtsBlob(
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

/** Plays via the shared player (stoppable + AnalyserNode). */
export async function playChatTts(
  text: string,
  lang: ChatSentenceLang,
): Promise<void> {
  await playTracked(text, lang);
}
