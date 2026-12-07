/**
 * Pack coherence critic (21 §7.2).
 * Reads each scene as one dialogue with the first accepted answer filled in,
 * and checks both directions: answer ↔ prior line, next line ↔ answer.
 */
import { z } from 'zod';
import { callClaudeJson } from '@/lib/generation/claudeClient';
import { callOpenAICompatibleJson } from '@/lib/generation/openaiCompatibleClient';
import { openaiCompatibleApiKey } from '@/lib/v2/generation/lesson/models';
import { estimateUsd } from '@/lib/v2/generation/lesson/prices';
import {
  buildRulesPrompt,
  seedFewShotBlock,
  sharedCachedSystemBlocks,
} from './packPrompt';
import {
  addConvoPackSessionSpend,
  assertConvoPackSpendAllowed,
  estimateCallUsd,
  resolveConvoCriticModel,
  type PackBuildUsage,
} from './packModel';
import type {
  ConvoBeat,
  ConvoPack,
  ConvoPackValidationIssue,
} from './types';

const CriticOutSchema = z.object({
  beats: z.array(
    z.object({
      id: z.string(),
      ok: z.boolean(),
      reason: z.string().default(''),
    }),
  ),
});

function learnerBeats(pack: ConvoPack): ConvoBeat[] {
  return pack.beats.filter(
    (b) =>
      b.kind === 'reply' ||
      b.kind === 'act' ||
      b.kind === 'act_open' ||
      b.kind === 'follow_up' ||
      b.kind === 'comeback',
  );
}

/** Scene-ordered dialogue scripts with the first accepted answer filled in. */
export function packForCritic(pack: ConvoPack) {
  const scenes = pack.scenes.map((scene) => {
    const beats = learnerBeats(pack).filter((b) => b.scene === scene.id);
    const script: Array<Record<string, unknown>> = [];
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i]!;
      const first = b.accepted[0]?.tl ?? '';
      const isComeback = b.kind === 'comeback';
      const prev = !isComeback && i > 0 ? beats[i - 1] : null;
      const next = i + 1 < beats.length ? beats[i + 1] : null;
      // Comebacks are standalone moments — do not chain previous main-arc lines.
      script.push({
        beat_id: b.id,
        kind: b.kind,
        speaker: b.speaker ?? null,
        narration_eg: b.narration_eg ?? null,
        character_line: b.line_tl ?? null,
        learner_says: first,
        previous_learner_said: isComeback
          ? null
          : (prev?.accepted[0]?.tl ?? null),
        previous_character_line: isComeback ? null : (prev?.line_tl ?? null),
        next_character_line: next?.kind === 'comeback' ? null : (next?.line_tl ?? null),
        next_narration_eg:
          next?.kind === 'comeback' ? null : (next?.narration_eg ?? null),
        next_beat_id: next?.kind === 'comeback' ? null : (next?.id ?? null),
        is_scene_opener: i === 0 || isComeback,
        is_comeback: isComeback,
        targets: b.targets,
      });
    }
    return {
      scene_id: scene.id,
      title_eg: scene.title_eg,
      place_eg: scene.place_eg,
      time_eg: scene.time_eg,
      dialogue: script,
    };
  });
  return {
    window_key: pack.window_key,
    scenes,
  };
}

const CRITIC_SYSTEM = `You are a critic for A-Z Talkie conversation-review packs (pt-PT).
You receive the pack as SCENE DIALOGUE SCRIPTS. In each scene, beats are in order.
For each beat, \`learner_says\` is the FIRST accepted answer (the path a correct learner takes).
Comebacks (\`is_comeback: true\`) are STANDALONE moments: ignore main-arc continuity; judge only narration_eg + character_line + learner_says for that beat.

For EVERY beat_id in every scene dialogue, return one entry: { id, ok, reason }.
Any ok=false is a FATAL pack failure (including comebacks).

Check BOTH directions (main-arc beats only for next/previous chaining):
1. Does \`learner_says\` fit the moment (narration_eg + character_line before it)?
2. Does the NEXT character line / narration fit what the learner just said?
   - A question the learner asks (Onde fica…? / O que é…?) MUST get an answer in the NEXT beat's character_line (e.g. «Está ali.» / «É uma banana.»). If the scene ends with no next character line that answers → ok=false. Comebacks are exempt (standalone).
   - «Quanto é?» / «Então, quanto é?» before day 8: the next beat may hand the bill («Aqui está a conta.» / «Aqui tem.») WITHOUT saying a number — that counts as answered. Do NOT require a price amount.
   - Thanks polarity MUST match who did the favour: the person who received help says Obrigado; the helper says De nada — never reverse. After a cashier bags/checks out, the LEARNER thanks and the cashier says De nada — never caixa «Obrigada!» → learner «De nada.»
   - «Mais alguma coisa?» must NOT open a scene (is_scene_opener + that line → ok=false) unless is_comeback with clear narration of a return visit.
   - A character must not thank the learner for paying when the character paid (or vice versa).

Also check PLACE / DEIXIS vs narration:
- aqui / ali / lá atrás must match where the thing is in narration_eg (in front of you → aqui, not ali; far back → lá atrás).
- isto / isso: item in the learner's hand → isto; item with the other person → isso. If the line uses isso but narration puts it in the learner's hand → ok=false (or the narration should put it with the employee).

Realism of quantities: «Queria um ovo» (a single egg) as a supermarket order is unnatural → ok=false.

ok=false with a short reason when any check fails. ok=true when the turn is a natural next step.
Cover every beat_id from the input exactly once. No extras.
Reply with ONE JSON object: { "beats": [ ... ] }.`;

export type CriticPackResult = {
  issues: ConvoPackValidationIssue[];
  entries: Array<{ id: string; ok: boolean; reason: string }>;
  usage: PackBuildUsage;
};

export async function criticConvoPack(
  pack: ConvoPack,
): Promise<CriticPackResult> {
  const resolved = resolveConvoCriticModel();
  await assertConvoPackSpendAllowed({
    label: 'convo-review-critic',
    estimateUsd: estimateCallUsd('critic'),
  });

  const expected = learnerBeats(pack);
  const user = JSON.stringify(packForCritic(pack), null, 2);
  const started = Date.now();

  let data: unknown;
  let model = resolved.model;
  let usageRaw = {
    input_tokens: 0,
    output_tokens: 0,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
  };

  // Same cached prefix text as pack/repair; critic instructions only after.
  const systemBlocks = sharedCachedSystemBlocks(CRITIC_SYSTEM);

  if (resolved.provider === 'anthropic' || resolved.provider === 'claude') {
    const result = await callClaudeJson('', user, {
      model: resolved.model,
      label: 'convo-review-critic',
      maxTokens: 8_000,
      skipProviderFork: true,
      systemBlocks,
    });
    data = result.data;
    model = result.model;
    usageRaw = {
      input_tokens: result.usage?.input_tokens ?? 0,
      output_tokens: result.usage?.output_tokens ?? 0,
      cache_creation_input_tokens:
        result.usage?.cache_creation_input_tokens ?? 0,
      cache_read_input_tokens: result.usage?.cache_read_input_tokens ?? 0,
    };
  } else {
    if (!openaiCompatibleApiKey()) {
      throw new Error('No API key for convo pack critic');
    }
    const system = `${buildRulesPrompt()}\n\n${seedFewShotBlock()}\n\n${CRITIC_SYSTEM}`;
    const result = await callOpenAICompatibleJson(system, user, {
      model: resolved.model,
      label: 'convo-review-critic',
      maxTokens: 8_000,
      systemBlocks,
      zodSchema: CriticOutSchema,
    });
    data = result.data;
    model = result.model;
    usageRaw = {
      input_tokens: result.usage?.input_tokens ?? 0,
      output_tokens: result.usage?.output_tokens ?? 0,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    };
  }

  const parsed = CriticOutSchema.safeParse(data);
  const entries = parsed.success ? parsed.data.beats : [];
  const byId = new Map(entries.map((e) => [e.id, e]));

  const issues: ConvoPackValidationIssue[] = [];
  for (const b of expected) {
    const e = byId.get(b.id);
    if (!e) {
      issues.push({
        level: 'fatal',
        code: 'coherence',
        message: `critic missing entry for beat ${b.id}`,
        beat_id: b.id,
      });
      continue;
    }
    if (!e.ok) {
      issues.push({
        level: 'fatal',
        code: 'coherence',
        message: e.reason || `beat ${b.id} not coherent`,
        beat_id: b.id,
      });
    }
  }

  const provider =
    resolved.provider === 'claude'
      ? 'anthropic'
      : resolved.provider === 'kimi'
        ? 'openai-compatible'
        : resolved.provider;
  const usage: PackBuildUsage = {
    label: 'convo-review-critic',
    input_tokens: usageRaw.input_tokens,
    output_tokens: usageRaw.output_tokens,
    cache_creation_input_tokens: usageRaw.cache_creation_input_tokens,
    cache_read_input_tokens: usageRaw.cache_read_input_tokens,
    model,
    duration_ms: Date.now() - started,
    cost_usd: estimateUsd(provider, model, usageRaw),
  };
  addConvoPackSessionSpend(usage.cost_usd ?? 0);

  return { issues, entries, usage };
}
