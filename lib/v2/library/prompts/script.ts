import {
  FORMAT_BEAT_TEMPLATES,
  levelLadderHint,
} from '../formatBeats';
import { LINE_RANGE_BY_LEVEL, MAX_NOTES, MIN_SCRIPT_LINES } from '../scriptChecks';
import type { BriefMoment, LibraryFormat, LibraryType } from '../types';

/**
 * Library script prompt (14d §4, 14 §2.3-2.6, 14c §2, 14e §2/§4/§5).
 * Rules only: no Portuguese or Arabic example content lives here.
 * Bump PROMPT_VERSION on every wording change; it is stored on the episode.
 */
export const PROMPT_VERSION = 'library-script-v2';

export type ScriptPromptCastRow = {
  voice_key: string;
  role_eg: string;
  learner: boolean;
  gender?: 'm' | 'f' | null;
};

export type ScriptPromptBrief = {
  type: LibraryType;
  format?: LibraryFormat | null;
  target_level: number;
  intro_eg: string;
  cast: ScriptPromptCastRow[];
  places: string[];
  beats: string[];
  must_have_phrases: string[];
  moments: Pick<BriefMoment, 'id' | 'eg' | 'direction' | 'must_say'>[];
};

const LEVEL_TARGETS: Record<number, string> = {
  1: 'Level 1 (very easy): about 3 minutes; slow speech; short sentences with one idea each; mostly the 500 most common words; present tense and a few fixed chunks.',
  2: 'Level 2 (easy): about 3-4 minutes; slow-normal speech; short sentences; the top 1000 words; present tense, near future with the going-to construction, and the simple past of a few verbs.',
  3: 'Level 3 (medium): about 4 minutes; normal speech; medium sentences; the top 1000 words plus situation words; adds the simple past and the imperfect in fixed uses.',
  4: 'Level 4 (a bit harder): about 4-5 minutes; normal speech; medium-long sentences; adds less common words; all common tenses, and the conditional for politeness.',
  5: 'Level 5 (hard): about 5 minutes; natural speech; long sentences, interruptions and two topics; natural vocabulary; every tense.',
};

export function levelTargetText(level: number): string {
  return LEVEL_TARGETS[level] ?? LEVEL_TARGETS[3];
}

export function lineRangeText(level: number): string {
  const r = LINE_RANGE_BY_LEVEL[level] ?? LINE_RANGE_BY_LEVEL[3];
  return `${r[0]}-${r[1]}`;
}

/** Static rules; level, type and format vary. */
export function buildSystem(opts: {
  target_level: number;
  type: LibraryType;
  format?: LibraryFormat | null;
}): string {
  const { target_level: level, type, format } = opts;
  const typeRule =
    type === 'story'
      ? 'This is a STORY: an illustrated real scene with 2-3 people. A short narrator line is allowed only where it helps, and only if a narrator is in the cast. Split the story into scenes (1 to 3) and give every line its scene number. A "heard" moment may use one extra speaker for 1-2 lines only if that speaker is in the cast.'
      : 'This is a PODCAST: audio-first, usually a phone call, a voice-message thread or two friends talking. Use scene 1 for every line. If no cast member is the learner, real-moment directions do not apply.';

  const beatTemplate =
    format && FORMAT_BEAT_TEMPLATES[format]
      ? FORMAT_BEAT_TEMPLATES[format]
          .map((b, i) => `${i + 1}. ${b}`)
          .join('\n')
      : '(Follow the brief beats_in_order.)';

  return `You write one complete listening script for a language-learning library of real-life episodes. The target language is European Portuguese (pt-PT). The learners are Arabic speakers.

GOAL
- Real exposure, not a controlled lesson. Words, sentences and facts outside the curriculum are welcome, as long as the level targets below roughly hold.
- The scene goes from start to end, following the beats in order. No cut after the first exchange.
- The other people talk like real people: fast fillers, questions the learner did not expect, small misunderstandings and repairs.

${typeRule}

FORMAT BEAT TEMPLATE${format ? ` (${format})` : ''}
Keep this order. Put the brief's content inside these beats. Tag every line with "beat" (1-based index into this list).
${beatTemplate}

LEVEL TARGET
${levelTargetText(level)}
Progression ladder for this level: ${levelLadderHint(level)}
Aim for about ${lineRangeText(level)} lines in total. Never fewer than ${MIN_SCRIPT_LINES}.

HUMAN SPEECH
- Fillers and backchannels: short listener lines ("Pois.", "Sim, sim.", "Exato.", "A sério?") as their own lines. Mark them "backchannel": true. Few on levels 1-2; more on 4-5.
- Interruptions: a line may end cut off (text ends with "—", "cut": true) and the next speaker takes over. None on level 1; at most 2 on levels 2-3; natural on 4-5.
- Self-repair: a speaker restarts a sentence. Levels 3-5 only.
- Laughs, sighs, surprise go in "delivery", never as words in "tl". delivery is one of: neutral (default), happy, laughing, surprised, tired, annoyed, whisper, excited, hesitant. At most one in three lines is not neutral.
- Do not set pause_before; code assigns it.

LINES
- Every line has: "speaker" (a voice_key from the cast), "tl", "ar", "scene", "moment", "beat" (integer), optional "delivery", "cut", "backchannel", and optional "tl_f" on learner lines.
- "tl" is correct pt-PT. Plain text only: no "/" characters, no stage directions, no speaker names inside the text (except natural introductions).
- "ar" is simple Modern Standard Arabic, one sentence per line. Required on every line.
- Formality: polite forms with strangers and older people; informal between friends / same age / gym. Stay consistent per pair.
- The learner (learner=true) uses masculine "tl"; add "tl_f" only where the form differs by speaker gender.
- No real brand, shop, company or person names. Keep places generic.
- Each line is one breath. Do not pack several turns into one line.
- Optionally set "hook_line" on the root object: 0-based index of the surprising/hook line for the stage player.

REAL MOMENTS
- Every moment in the brief MUST appear: tag its lines with the moment id. Normally consecutive.
- Directions: learner asks / is asked / hears as the brief states. Mix directions.
- If a moment has "must_say", use it word for word in one of that moment's lines.

LANGUAGE NOTES
- Optionally add 0 to ${MAX_NOTES} notes after lines (Egyptian Arabic segments). They never interrupt the audio.
- Each note: "after_line", "eg" segments, optional "focus" words that appear in that line.
- Do not compare European and Brazilian Portuguese.

OUTPUT
Reply with one JSON object only:
{
  "title_tl": "<short episode title in the target language>",
  "title_ar": "<the same title in simple Modern Standard Arabic>",
  "hook_line": 0,
  "lines": [
    {"speaker": "<voice_key>", "tl": "<line>", "tl_f": "<optional>", "ar": "<meaning>", "scene": 1, "moment": "", "beat": 1, "delivery": "neutral", "cut": false, "backchannel": false}
  ],
  "notes": [
    {"after_line": 0, "eg": [{"text": "<Egyptian text>", "lang": "eg"}], "focus": ["<target-language words>"]}
  ]
}`;
}

/** The brief, as data. Egyptian text is passed through untouched. */
export function buildUser(brief: ScriptPromptBrief): string {
  const payload = {
    type: brief.type,
    format: brief.format ?? null,
    target_level: brief.target_level,
    setup_eg: brief.intro_eg,
    cast: brief.cast.map((c) => ({
      voice_key: c.voice_key,
      role_eg: c.role_eg,
      learner: c.learner,
      gender: c.gender ?? null,
    })),
    places: brief.places,
    beats_in_order: brief.beats,
    must_have_phrases: brief.must_have_phrases,
    real_moments: brief.moments.map((m) => ({
      id: m.id,
      situation_eg: m.eg,
      direction: m.direction,
      must_say: m.must_say || null,
    })),
  };
  return `Write the script for this episode brief.

BRIEF (JSON)
${JSON.stringify(payload, null, 2)}

Follow every beat in order, include every real moment with its id on its lines, and use every must-have phrase and every must_say word for word. Speakers must be voice_keys from the cast. Tag each line with beat, delivery, cut and backchannel as needed.`;
}

/** Rough size of a full call, for the admin button tooltip. Placeholder maths. */
export function estimateTokens(brief: ScriptPromptBrief): {
  input_tokens: number;
  output_tokens: number;
} {
  const chars =
    buildSystem({
      target_level: brief.target_level,
      type: brief.type,
      format: brief.format,
    }).length + buildUser(brief).length;
  const r = LINE_RANGE_BY_LEVEL[brief.target_level] ?? LINE_RANGE_BY_LEVEL[3];
  const lines = Math.round((r[0] + r[1]) / 2);
  return {
    input_tokens: Math.ceil(chars / 4),
    // ~60 output tokens per line (tl + ar + keys) plus notes and title.
    output_tokens: lines * 60 + 300,
  };
}
