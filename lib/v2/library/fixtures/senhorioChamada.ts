/**
 * Dev-only landlord-call fixture for the stage player (14f).
 * Fake timings; no audio file — use fixture clock mode.
 */
import {
  layoutFromFormat,
  type LibraryEpisodeView,
  type LibraryLine,
  type LibraryTokenTiming,
} from '../types';

function tokensFor(
  text: string,
  start: number,
  end: number,
  extras?: Partial<Record<string, Pick<LibraryTokenTiming, 'key' | 'say' | 'meaning_ar'>>>,
): LibraryTokenTiming[] {
  const parts = text.split(/\s+/).filter(Boolean);
  if (!parts.length) {
    return [{ text, start, end }];
  }
  const dur = end - start;
  const step = dur / parts.length;
  return parts.map((word, i) => {
    const clean = word.replace(/[?!.,—]+$/u, '') || word;
    const extra = extras?.[clean] ?? extras?.[word];
    return {
      text: word,
      start: start + i * step,
      end: start + (i + 1) * step,
      ...extra,
    };
  });
}

function line(opts: {
  tl: string;
  ar: string;
  speaker: string;
  start: number;
  end: number;
  backchannel?: boolean;
  tokenExtras?: Partial<
    Record<string, Pick<LibraryTokenTiming, 'key' | 'say' | 'meaning_ar'>>
  >;
}): LibraryLine {
  return {
    tl: opts.tl,
    ar: opts.ar,
    speaker: opts.speaker,
    delivery: 'neutral',
    backchannel: opts.backchannel,
    timing: { start: opts.start, end: opts.end },
    tokens: tokensFor(opts.tl, opts.start, opts.end, opts.tokenExtras),
  };
}

/** Line indexes match the episode.lines array (0-based). hook_line is index 2. */
export const SENHORIO_CHAMADA_FIXTURE: LibraryEpisodeView = {
  slug: 'senhorio-chamada-fixture',
  type: 'podcast',
  format: 'phone_call',
  layout: layoutFromFormat('phone_call'),
  target_level: 3,
  title_tl: 'Chamada com o senhorio',
  title_ar: 'مكالمة مع صاحب الشقة',
  intro_eg: 'بتتصل بصاحب الشقة عشان الأوضة.',
  hook_line: 2,
  cast: [
    {
      key: 'carlos',
      name_tl: 'Carlos',
      name_ar: 'كارلوس',
      accent: 'var(--color-v2-cast-a)',
    },
    {
      key: 'yassin',
      name_tl: 'إنت',
      name_ar: 'إنت',
      learner: true,
      accent: 'var(--color-v2-cast-b)',
    },
  ],
  keep_line_indexes: [1, 3, 5],
  lines: [
    line({
      tl: 'Estou, sim?',
      ar: 'ألو، أيوه؟',
      speaker: 'carlos',
      start: 0,
      end: 2.2,
    }),
    line({
      tl: 'Boa tarde. Liguei por causa do quarto.',
      ar: 'مساء الخير. بتصل بخصوص الأوضة.',
      speaker: 'yassin',
      start: 2.2,
      end: 5.0,
    }),
    line({
      tl: 'São setecentos euros por mês.',
      ar: '٧٠٠ يورو في الشهر.',
      speaker: 'carlos',
      start: 5.0,
      end: 7.5,
    }),
    line({
      tl: 'Setecentos?! E as despesas?',
      ar: '٧٠٠؟! وطيب المصاريف؟',
      speaker: 'yassin',
      start: 7.5,
      end: 10.0,
      tokenExtras: {
        despesas: {
          key: true,
          say: 'دِشبيزاش',
          meaning_ar: 'المصاريف',
        },
      },
    }),
    line({
      tl: 'Pois.',
      ar: 'أيوه.',
      speaker: 'carlos',
      start: 10.0,
      end: 10.3,
      backchannel: true,
    }),
    line({
      tl: 'As despesas estão incluídas.',
      ar: 'المصاريف داخلة في الإيجار.',
      speaker: 'carlos',
      start: 10.3,
      end: 12.8,
      tokenExtras: {
        despesas: {
          key: true,
          say: 'دِشبيزاش',
          meaning_ar: 'المصاريف',
        },
      },
    }),
    line({
      tl: 'Posso ver o quarto amanhã?',
      ar: 'ينفع أشوف الأوضة بكرة؟',
      speaker: 'yassin',
      start: 12.8,
      end: 15.3,
    }),
  ],
  portraits: {},
};

export const SENHORIO_FIXTURE_DURATION_S =
  SENHORIO_CHAMADA_FIXTURE.lines[
    SENHORIO_CHAMADA_FIXTURE.lines.length - 1
  ]!.timing.end;
