/**
 * Prefer recorded Nour audio when present; otherwise live TTS text.
 * Pure — no DOM / fetch (those live in the player speech helpers).
 */
export function preferTeacherAudio(opts: {
  text: string;
  audioUrl?: string | null;
}): { kind: 'url'; url: string } | { kind: 'tts'; text: string } | null {
  const url = opts.audioUrl?.trim();
  if (url) return { kind: 'url', url };
  const text = opts.text.trim();
  if (!text) return null;
  return { kind: 'tts', text };
}
