/** Client-safe cast labels + Azure voices (mirrors lib/v2/characters/registry). */

const CAST: Record<string, { name: string; voice: string }> = {
  manuel: { name: 'Manuel', voice: 'pt-PT-DuarteNeural' },
  ines: { name: 'Inês', voice: 'pt-PT-RaquelNeural' },
  tiago: { name: 'Tiago', voice: 'pt-PT-Rui:MAI-Voice-2' },
  carlos: { name: 'Carlos', voice: 'pt-PT-DuarteNeural' },
  graca: { name: 'Dona Graça', voice: 'pt-PT-FernandaNeural' },
  dona_graca: { name: 'Dona Graça', voice: 'pt-PT-FernandaNeural' },
  caixa: { name: 'Rita', voice: 'pt-PT-FernandaNeural' },
  funcionario_supermercado: {
    name: 'João',
    voice: 'pt-PT-DuarteNeural',
  },
  nour: { name: 'نور', voice: 'pt-PT-RaquelNeural' },
};

export function castDisplayName(speaker?: string | null): string {
  if (!speaker) return '…';
  const key = speaker.toLowerCase().replace(/\s+/g, '_');
  return CAST[key]?.name ?? speaker;
}

export function castVoice(speaker?: string | null): string {
  if (!speaker) return 'pt-PT-RaquelNeural';
  const key = speaker.toLowerCase().replace(/\s+/g, '_');
  return CAST[key]?.voice ?? 'pt-PT-RaquelNeural';
}
