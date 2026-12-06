/** Whisper often invents these on silence / near-silence. */
const ARTEFACT_EXACT = new Set(
  [
    'obrigado',
    'obrigado.',
    'obrigada',
    'obrigada.',
    'legendas',
    'legendas.',
    'legendas pelo amara',
    'legendas pelo amara.',
    'legendas pela amara',
    'thanks for watching',
    'thank you for watching',
    'subscribe',
    'thanks',
    'thank you',
    '.',
    '…',
    '...',
  ].map((s) => s.toLowerCase()),
);

function normalizeArtefact(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ');
}

/** True when the transcript looks like a Whisper silence hallucination. */
export function isSilenceArtefact(transcript: string): boolean {
  const t = normalizeArtefact(transcript);
  if (!t) return true;
  if (ARTEFACT_EXACT.has(t)) return true;
  if (t.startsWith('legendas')) return true;
  if (t.startsWith('thanks for watching')) return true;
  if (t.startsWith('thank you for watching')) return true;
  return false;
}
