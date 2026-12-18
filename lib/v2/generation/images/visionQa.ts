import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';
import type { ImageSpec } from './templates';
import { getImageTheme } from '@/lib/v2/images/themes';
import { estimateUsd, round4 } from '@/lib/v2/generation/lesson/prices';

export type VisionQaResult = {
  ok: boolean;
  answers: {
    no_text: boolean;
    person_count_ok: boolean;
    subject_clear: boolean;
    style_ok: boolean;
    meaning_ok: boolean;
    interacting_ok: boolean;
    /** Object-only: subject fills ≥ half the frame on plain white paper. */
    object_frame_ok?: boolean;
    /** Scene/action: colours match the assigned theme. */
    theme_ok?: boolean;
  };
  raw: string;
  cost_usd: number;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
  /** Set when levelCard QA fails style_ok — short English why. */
  style_fail_reason?: string | null;
};

export type VisionQaOptions = {
  /** Level flashcards (22 §5.0): no person_count gate; meaning on sentence. */
  levelCard?: boolean;
  /**
   * Number cards: the Western digit is the subject.
   * `no_text` passes when that numeral is present and nothing else is readable.
   */
  allowDigits?: boolean;
  /** Expected Western digit when `allowDigits` (e.g. "19"). */
  digit?: string;
};

function haikuModel(): string {
  return process.env.CLAUDE_HAIKU_MODEL?.trim() || 'claude-haiku-4-5';
}

/**
 * Meaning question for level cards (22 §5.0 Q2).
 * Judges the scene; English sentence is context only.
 */
export function levelCardMeaningQuestion(
  scene: string,
  sentence?: string,
): string {
  const sceneLine = scene.trim();
  const sent = (sentence ?? '').trim();
  if (sent) {
    return `meaning_ok: This picture is for the sentence '${sent}'. Does it show: ${sceneLine}?`;
  }
  return `meaning_ok: Does this picture show: ${sceneLine}?`;
}

/**
 * Apply level-card gates after Haiku parse (22 §5.0).
 * ok = no_text && style_ok && meaning_ok only.
 */
export function applyLevelCardQaGates(
  answers: VisionQaResult['answers'],
  opts?: { intent?: string },
): VisionQaResult['answers'] {
  const next = { ...answers };
  // Scene text decides people — never gate on person_count.
  next.person_count_ok = true;
  next.subject_clear = true;
  next.interacting_ok = true;
  next.object_frame_ok = true;
  next.theme_ok = true;
  if (!(opts?.intent ?? '').trim()) next.meaning_ok = true;
  return next;
}

export function levelCardQaOk(answers: VisionQaResult['answers']): boolean {
  return Boolean(answers.no_text && answers.style_ok && answers.meaning_ok);
}

/**
 * Haiku vision QA — style + meaning; branched by image kind (19 §6).
 * Pass `{ levelCard: true }` for vocab-level flashcards (22 §5.0).
 */
export async function visionQa(
  image: string | Buffer,
  spec: ImageSpec,
  opts?: VisionQaOptions,
): Promise<VisionQaResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY or CLAUDE_API_KEY is not set');
  }

  const levelCard = Boolean(opts?.levelCard);
  const digit = (opts?.digit ?? '').trim();
  const allowDigits = Boolean(opts?.allowDigits && digit);
  const isObject = spec.type === 'object';
  const expectedPeople = isObject ? 0 : (spec.characters?.length ?? 0);
  const needsInteraction =
    !levelCard &&
    !isObject &&
    (expectedPeople >= 2 ||
      spec.type === 'scene' ||
      spec.type === 'story_panel');
  const intent = allowDigits
    ? `the numeral ${digit}`
    : (spec.intent || spec.subject || '').trim();
  const theme = !isObject && !levelCard ? getImageTheme(spec.theme) : null;
  const buf = typeof image === 'string' ? readFileSync(image) : image;
  const b64 = buf.toString('base64');

  const qaContext = (spec.qa_context ?? '').trim();
  const meaningQ = levelCard
    ? levelCardMeaningQuestion(intent, qaContext)
    : allowDigits
      ? `meaning_ok: Does this picture clearly show the Western numeral "${digit}" as the main subject?`
      : isObject
        ? `meaning_ok: Without any label, would a learner clearly say this picture shows "${intent || spec.subject}"? (true only if the meaning is unmistakable)`
        : `meaning_ok: Does this image clearly show this intended meaning (not a symbolic shortcut): "${intent}"?`;

  const styleQ = isObject
    ? `style_ok: Is it ink linework with soft watercolour washes on textured white paper (not photorealistic, not 3D, not cartoon sticker)?`
    : `style_ok: Is it ink linework with soft watercolour washes on textured paper, adult proportions (not photorealistic, not 3D, not childish cartoon)?`;

  const noTextQ = allowDigits
    ? `no_text: The image should show the Western numeral ${digit} as the main subject. Set true if that numeral is clearly visible and there is NO other readable text, letters, or extra numbers. Set false if other text/letters appear, or if the numeral ${digit} is missing.`
    : `no_text: Is there NO readable text, letters, or numbers in the image? (true = no text)`;

  const objectExtra = isObject
    ? `
7. object_frame_ok: Is the subject alone (no people, no hands), filling at least half the frame, on a plain white / paper background with no room or tabletop scene and no writing on packets or labels?
8. theme_ok: Set true (objects have no colour theme).`
    : `
7. object_frame_ok: Set true (not an object image).
8. theme_ok: ${
        theme
          ? `Do the colours and light roughly match this theme — colours: ${theme.colours}; light: ${theme.light}? true if yes.`
          : 'Set true (no theme assigned).'
      }`;

  const levelExtra = levelCard
    ? `
Also include "style_fail_reason": null if style_ok is true, otherwise a short English phrase saying why the style failed.`
    : '';

  const model = haikuModel();
  const client = new Anthropic({ apiKey });
  const msg = await client.messages.create({
    model,
    max_tokens: 450,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/png', data: b64 },
          },
          {
            type: 'text',
            text: levelCard
              ? `Answer these questions about the illustration with YES or NO only, as JSON:
{"no_text":true/false,"style_ok":true/false,"meaning_ok":true/false,"style_fail_reason":null}

1. ${noTextQ}
2. ${styleQ}
3. ${meaningQ}
${levelExtra}

Do NOT judge how many people appear. JSON only.`
              : `Answer these questions about the illustration with YES or NO only, as JSON:
{"no_text":true/false,"person_count_ok":true/false,"subject_clear":true/false,"style_ok":true/false,"meaning_ok":true/false,"interacting_ok":true/false,"object_frame_ok":true/false,"theme_ok":true/false}

1. ${noTextQ}
2. person_count_ok: Is the number of foreground people exactly ${expectedPeople}? (true if yes; if expected is 0, true only when there are no people and no hands in the foreground)
3. subject_clear: Is the subject "${allowDigits ? `the numeral ${digit}` : spec.subject}" clear without explanation?
4. ${styleQ}
5. ${meaningQ}
6. interacting_ok: ${
                  needsInteraction
                    ? 'Are the two people interacting with each other (eye contact or a gesture toward each other)? true only if yes — not side-by-side facing the camera, not one person walking past.'
                    : 'Set true (interaction not required for this image).'
                }
${objectExtra}

JSON only.`,
          },
        ],
      },
    ],
  });

  const block = msg.content.find((b) => b.type === 'text');
  const raw = block && block.type === 'text' ? block.text : '';
  let answers: VisionQaResult['answers'] = {
    no_text: false,
    person_count_ok: false,
    subject_clear: false,
    style_ok: false,
    meaning_ok: false,
    interacting_ok: false,
    object_frame_ok: false,
    theme_ok: false,
  };
  let style_fail_reason: string | null = null;
  try {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      const parsed = JSON.parse(raw.slice(start, end + 1)) as Record<
        string,
        unknown
      >;
      const { style_fail_reason: sfr, ...rest } = parsed;
      answers = { ...answers, ...rest };
      if (typeof sfr === 'string' && sfr.trim()) {
        style_fail_reason = sfr.trim();
      }
    }
  } catch {
    // leave false
  }

  if (levelCard) {
    answers = applyLevelCardQaGates(answers, { intent });
  } else {
    if (!intent) answers.meaning_ok = true;
    if (!needsInteraction) answers.interacting_ok = true;
    if (!isObject) answers.object_frame_ok = true;
    if (!theme) answers.theme_ok = true;
  }

  const ok = levelCard
    ? levelCardQaOk(answers)
    : answers.no_text &&
      answers.person_count_ok &&
      answers.subject_clear &&
      answers.style_ok &&
      answers.meaning_ok &&
      answers.interacting_ok &&
      Boolean(answers.object_frame_ok) &&
      Boolean(answers.theme_ok);

  if (levelCard && answers.style_ok) style_fail_reason = null;
  if (levelCard && !answers.style_ok && !style_fail_reason) {
    style_fail_reason = 'style_ok false (no detail from model)';
  }

  const usage = {
    input_tokens: msg.usage?.input_tokens ?? 0,
    output_tokens: msg.usage?.output_tokens ?? 0,
  };
  const cost_usd = round4(
    estimateUsd('anthropic', model, {
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
    }),
  );

  return {
    ok,
    answers,
    raw,
    cost_usd,
    usage,
    ...(levelCard ? { style_fail_reason } : {}),
  };
}
