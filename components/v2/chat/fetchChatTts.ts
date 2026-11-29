import { NOUR_OMNI_SPEAKER, NOUR_PT_VOICE } from '@/lib/v2/chat/voices';
import type { ChatSentenceLang } from '@/lib/v2/chat/splitSentences';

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

export async function playChatTts(
  text: string,
  lang: ChatSentenceLang,
): Promise<void> {
  const blob = await fetchChatTtsBlob(text, lang);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  try {
    await audio.play();
    await new Promise<void>((resolve) => {
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
