/**
 * §7.2 pack builder: generate → code validate → critic → repair →
 * code validate → critic → ready | flagged.
 * No synthesizer. Live turns stay on Qwen.
 */
import { z } from 'zod';
import { callOpenAICompatibleJson } from '@/lib/generation/openaiCompatibleClient';
import { callClaudeJson, zodToolSchema } from '@/lib/generation/claudeClient';
import { openaiCompatibleApiKey } from '@/lib/v2/generation/lesson/models';
import { estimateUsd } from '@/lib/v2/generation/lesson/prices';
import { functionWordSets } from '@/lib/v2/generation/lesson/functionWords';
import {
  logWindowItemIds,
  windowItemsForPackBuild,
} from './lexicon';
import { codeRepairConvoPack } from './codeRepair';
import { criticConvoPack } from './criticPack';
import {
  buildRulesPrompt,
  seedFewShotBlock,
  sharedCachedSystemBlocks,
} from './packPrompt';
import {
  addConvoPackSessionSpend,
  assertConvoPackSpendAllowed,
  estimateCallUsd,
  resetConvoPackSpendSession,
  resolveConvoPackModel,
  resolveConvoRepairModel,
  type ConvoModelRole,
  type PackBuildUsage,
} from './packModel';
import { validateConvoReviewPack } from './validatePack';
import type { ConvoBeat, ConvoPack, ConvoScene } from './types';
import { windowKeyFromDays } from './windowKey';

export type { PackBuildUsage } from './packModel';

const PACK_MAX_TOKENS = 32_000;

const BeatSchema = z
  .object({
    id: z.string().optional(),
    scene: z.string(),
    kind: z.enum(['reply', 'act', 'act_open', 'follow_up', 'comeback']),
    speaker: z.string().optional(),
    narration_eg: z.string().optional(),
    line_tl: z.string().optional(),
    line_ar: z.string().optional(),
    accepted: z
      .array(
        z.object({
          tl: z.string(),
          slot: z.string().optional(),
          slot_value: z.string().optional(),
        }),
      )
      .default([]),
    accepted_f: z
      .array(
        z.object({
          tl: z.string(),
          slot: z.string().optional(),
          slot_value: z.string().optional(),
        }),
      )
      .optional(),
    nudge: z
      .array(z.object({ tl: z.string(), note_eg: z.string() }))
      .optional(),
    hint_eg: z.string().default(''),
    help_first_words: z.string().optional(),
    after_correct_eg: z.string().optional(),
    next_line: z.string().optional(),
    targets: z
      .array(
        z.object({
          item_id: z.string().optional(),
          pattern_id: z.string().optional(),
          skill: z.enum(['speaking', 'writing', 'listening']),
        }),
      )
      .default([]),
    optional: z.boolean().optional(),
    requires: z
      .object({
        previous_includes: z.string().optional(),
        previous_missing: z.string().optional(),
        slot_in: z.array(z.string()).optional(),
        slot: z.string().optional(),
      })
      .optional(),
    slot: z.string().optional(),
    slot_values: z.array(z.string()).optional(),
  })
  .passthrough();

const PackOutSchema = z.object({
  scenes: z.array(
    z.object({
      id: z.string(),
      title_eg: z.string(),
      place_eg: z.string().optional(),
      time_eg: z.string().optional(),
    }),
  ),
  beats: z.array(BeatSchema),
  comebacks: z.record(z.string(), z.string()).optional(),
});

const BeatRepairOutSchema = z.object({
  beats: z.array(BeatSchema).min(1),
});

const ScenePlanSchema = z.object({
  scenes: z.array(
    z.object({
      id: z.string(),
      title_eg: z.string(),
      place_eg: z.string().optional(),
      time_eg: z.string().optional(),
      beat_plan: z
        .array(
          z.object({
            kind: z.enum(['reply', 'act', 'act_open', 'follow_up', 'comeback']),
            target_ids: z.array(z.string()).default([]),
            note: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ),
});

const SceneBeatsSchema = z.object({
  beats: z.array(BeatSchema),
  comebacks: z.record(z.string(), z.string()).optional(),
});

export type PackBuildResult = {
  pack: ConvoPack;
  usage: PackBuildUsage[];
  failed_checks: string[];
  build_ms: number;
  /** Fatals after first generate+critic (before repair). */
  first_try_fatals?: string[];
  /** What the repair round fixed / still failed. */
  repair_notes?: string[];
  /** Whether the 1–3 beat targeted repair ran. */
  beat_repair?: boolean;
};

export type GeneratePackFn = (input: {
  windowDays: number[];
  system: string;
  user: string;
  repair?: string;
  label?: string;
}) => Promise<{
  data: unknown;
  usage: PackBuildUsage;
}>;

function usageFromClaude(
  label: string,
  model: string,
  provider: string,
  result: {
    model: string;
    durationMs: number;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  },
  extra?: { json_chars?: number; thinking?: 'disabled' | 'default' },
): PackBuildUsage {
  const u = {
    input_tokens: result.usage?.input_tokens ?? 0,
    output_tokens: result.usage?.output_tokens ?? 0,
    cache_creation_input_tokens:
      result.usage?.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: result.usage?.cache_read_input_tokens ?? 0,
  };
  return {
    label,
    ...u,
    json_chars: extra?.json_chars,
    thinking: extra?.thinking,
    model: result.model || model,
    duration_ms: result.durationMs,
    cost_usd: estimateUsd(provider, result.model || model, u),
  };
}

function roleForGenerate(input: {
  repair?: string;
  label?: string;
}): ConvoModelRole {
  const label = input.label ?? '';
  if (
    input.repair ||
    label.includes('repair') ||
    label.includes('beat-repair')
  ) {
    return 'repair';
  }
  return 'pack';
}

export const defaultGeneratePack: GeneratePackFn = async (input) => {
  const role = roleForGenerate(input);
  const resolved =
    role === 'repair' ? resolveConvoRepairModel() : resolveConvoPackModel();
  const label =
    input.label ??
    (input.repair ? 'convo-review-repair' : 'convo-review-pack');
  await assertConvoPackSpendAllowed({
    label,
    estimateUsd: estimateCallUsd(role),
  });

  const provider =
    resolved.provider === 'claude' ? 'anthropic' : resolved.provider;
  const extra = input.repair
    ? `REPAIR: Fix these fatal checks:\n${input.repair}`
    : undefined;
  const systemBlocks = sharedCachedSystemBlocks(extra);

  let data: unknown;
  let usage: PackBuildUsage;

  if (resolved.provider === 'anthropic' || resolved.provider === 'claude') {
    // Legacy systemPrompt ignored when systemBlocks set — pass '' so nothing
    // variable can prepend the cached rules+seeds prefix.
    const result = await callClaudeJson('', input.user, {
      model: resolved.model,
      label,
      maxTokens: PACK_MAX_TOKENS,
      skipProviderFork: true,
      systemBlocks,
    });
    data = result.data;
    const jsonChars = JSON.stringify(result.data ?? {}).length;
    usage = usageFromClaude(label, resolved.model, provider, result, {
      json_chars: jsonChars,
      thinking: 'disabled',
    });
  } else {
    if (!openaiCompatibleApiKey()) {
      throw new Error('No API key for convo pack build');
    }
    const system = extra
      ? `${buildRulesPrompt()}\n\n${seedFewShotBlock()}\n\n${extra}`
      : `${buildRulesPrompt()}\n\n${seedFewShotBlock()}`;
    const isBeatRepair = label.includes('beat-repair');
    const result = await callOpenAICompatibleJson(system, input.user, {
      model: resolved.model,
      label,
      maxTokens: PACK_MAX_TOKENS,
      systemBlocks,
      tool: {
        name: isBeatRepair ? 'submit_beat_repair' : 'submit_convo_pack',
        description: isBeatRepair
          ? 'Submit replacement beats JSON'
          : 'Submit the conversation-review pack JSON',
        inputSchema: zodToolSchema(
          isBeatRepair ? BeatRepairOutSchema : PackOutSchema,
        ),
      },
      zodSchema: isBeatRepair ? BeatRepairOutSchema : PackOutSchema,
    });
    data = result.data;
    const u = {
      input_tokens: result.usage?.input_tokens ?? 0,
      output_tokens: result.usage?.output_tokens ?? 0,
    };
    const jsonChars = JSON.stringify(result.data ?? {}).length;
    usage = {
      label,
      ...u,
      json_chars: jsonChars,
      thinking: 'disabled',
      model: result.model,
      duration_ms: result.durationMs,
      cost_usd: estimateUsd(
        provider === 'kimi' ? 'openai-compatible' : provider,
        result.model,
        u,
      ),
    };
  }

  addConvoPackSessionSpend(usage.cost_usd ?? 0);
  return { data, usage };
};

export function buildUserPrompt(windowDays: number[]): string {
  const items = windowItemsForPackBuild(windowDays);
  logWindowItemIds(windowDays);
  const fw = functionWordSets('pt-PT');
  const knownFw = [...fw.tokens].slice(0, 200);

  return JSON.stringify(
    {
      window_days: windowDays,
      window_key: windowKeyFromDays(windowDays),
      core_and_real_world_items: items.map((it) => ({
        id: it.id,
        day: it.day,
        tl: it.tl,
        eg: it.eg,
        tl_f: it.tl_f,
        role: it.role,
        replies_to: it.replies_to,
        variant_group: it.variant_group,
        priority: it.priority,
        source: it.source,
        recycle: it.recycle,
      })),
      function_words: knownFw,
      cast: [
        'manuel',
        'ines',
        'tiago',
        'carlos',
        'dona_graca',
        'caixa',
        'funcionario_supermercado',
      ],
      cast_roles: {
        manuel: 'café owner — café only',
        ines: 'colleague — never supermarket staff',
        tiago: 'colleague — never supermarket staff',
        carlos: 'manager',
        dona_graca: 'neighbour',
        caixa: 'supermarket / shop cashier',
        funcionario_supermercado: 'supermarket aisle / fruit staff',
      },
      note: 'Items with recycle:false are the window focus. recycle:true may appear in at most 3 turns. Use caixa / funcionario_supermercado in supermarket scenes.',
    },
    null,
    2,
  );
}

/** Assign stable beat ids and derive comebacks map in code. */
export function assignBeatIdsAndComebacks(
  windowDays: number[],
  scenes: ConvoScene[],
  beats: ConvoBeat[],
): { beats: ConvoBeat[]; comebacks: Record<string, string> } {
  const newest = windowDays[0] ?? 1;
  const sceneOrder = new Map(scenes.map((s, i) => [s.id, i + 1]));
  const counters = new Map<string, number>();
  const nextId = (sceneId: string) => {
    const sn = sceneOrder.get(sceneId) ?? 1;
    const n = (counters.get(sceneId) ?? 0) + 1;
    counters.set(sceneId, n);
    return `w${newest}.s${sn}.b${n}`;
  };

  // Preserve model id → new id for comeback remap when merging repairs
  const idMap = new Map<string, string>();
  const assigned: ConvoBeat[] = beats.map((b) => {
    const id = nextId(b.scene);
    if (b.id) idMap.set(b.id, id);
    return { ...b, id };
  });

  const comebacks: Record<string, string> = {};
  for (const b of assigned) {
    if (b.kind !== 'comeback') continue;
    for (const t of b.targets) {
      const key = t.item_id || t.pattern_id;
      if (key && !comebacks[key]) comebacks[key] = b.id;
    }
  }
  return { beats: assigned, comebacks };
}

function normalizePack(windowDays: number[], raw: unknown): ConvoPack {
  const parsed = PackOutSchema.parse(raw);
  const key = windowKeyFromDays(windowDays);
  const scenes = parsed.scenes as ConvoScene[];
  const { beats, comebacks } = assignBeatIdsAndComebacks(
    windowDays,
    scenes,
    parsed.beats as ConvoBeat[],
  );
  return {
    window_key: key,
    window_days: windowDays,
    version: '1',
    status: 'draft',
    scenes,
    beats,
    comebacks,
    warnings: [],
  };
}

function tryNormalize(
  windowDays: number[],
  raw: unknown,
): { pack: ConvoPack } | { error: string } {
  try {
    return { pack: normalizePack(windowDays, raw) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

async function generateSceneByScene(
  windowDays: number[],
  user: string,
  generate: GeneratePackFn,
  usage: PackBuildUsage[],
): Promise<ConvoPack> {
  const planRaw = await generate({
    windowDays,
    system: buildRulesPrompt(),
    user: `${user}\n\nReturn ONLY a scene plan JSON: { "scenes": [{ "id", "title_eg", "place_eg", "time_eg", "beat_plan": [{ "kind", "target_ids", "note" }] }] }. 2–5 scenes, totaling 10–17 core beats.`,
    label: 'convo-review-scene-plan',
  });
  usage.push(planRaw.usage);
  const plan = ScenePlanSchema.parse(planRaw.data);

  const allBeats: ConvoBeat[] = [];

  for (const scene of plan.scenes) {
    const sceneUser = `${user}\n\nWrite beats ONLY for this scene:\n${JSON.stringify(scene, null, 2)}\n\nReturn JSON: { "beats": [...] }. Every beat.scene must be "${scene.id}". Omit beat ids and comebacks map.`;
    const sceneRaw = await generate({
      windowDays,
      system: buildRulesPrompt(),
      user: sceneUser,
      label: `convo-review-scene:${scene.id}`,
    });
    usage.push(sceneRaw.usage);
    const parsed = SceneBeatsSchema.parse(sceneRaw.data);
    for (const b of parsed.beats) {
      allBeats.push({ ...b, scene: scene.id } as ConvoBeat);
    }
  }

  const scenes = plan.scenes.map((s) => ({
    id: s.id,
    title_eg: s.title_eg,
    place_eg: s.place_eg,
    time_eg: s.time_eg,
  }));
  const { beats, comebacks } = assignBeatIdsAndComebacks(
    windowDays,
    scenes,
    allBeats,
  );

  return {
    window_key: windowKeyFromDays(windowDays),
    window_days: windowDays,
    version: '1',
    status: 'draft',
    scenes,
    beats,
    comebacks,
    warnings: ['built_scene_by_scene'],
  };
}

function formatFatals(
  issues: Array<{ code: string; message: string; beat_id?: string }>,
): string[] {
  return issues.map(
    (f) => `${f.code}: ${f.message}${f.beat_id ? ` (${f.beat_id})` : ''}`,
  );
}

function logBuildSummary(
  key: string,
  usage: PackBuildUsage[],
  buildMs: number,
  status: string,
): void {
  const inn = usage.reduce((s, u) => s + u.input_tokens, 0);
  const out = usage.reduce((s, u) => s + u.output_tokens, 0);
  const cacheR = usage.reduce(
    (s, u) => s + (u.cache_read_input_tokens ?? 0),
    0,
  );
  const cacheW = usage.reduce(
    (s, u) => s + (u.cache_creation_input_tokens ?? 0),
    0,
  );
  const cost = usage.reduce((s, u) => s + (u.cost_usd ?? 0), 0);
  const jsonChars = usage.reduce((s, u) => s + (u.json_chars ?? 0), 0);
  console.info(
    `[convo-review:build] pack=${key} status=${status} calls=${usage.length} in=${inn} out=${out} json_chars=${jsonChars} cache_read=${cacheR} cache_write=${cacheW} cost_usd=${cost.toFixed(4)} ms=${buildMs}`,
  );
  for (const u of usage) {
    console.info(
      `[convo-review:build]   call=${u.label ?? '?'} model=${u.model} thinking=${u.thinking ?? 'default'} in=${u.input_tokens} out=${u.output_tokens} json_chars=${u.json_chars ?? '—'} cache_read=${u.cache_read_input_tokens ?? 0} cache_write=${u.cache_creation_input_tokens ?? 0} cost_usd=${(u.cost_usd ?? 0).toFixed(4)} ms=${u.duration_ms}`,
    );
  }
}

/**
 * Build a pack for a window. Ends in ready or flagged only.
 */
export async function buildConvoReviewPack(opts: {
  windowDays: number[];
  generate?: GeneratePackFn;
  /** @deprecated synthesizer removed — ignored */
  allowSynthesize?: boolean;
  /** Inject critic (tests). */
  critic?: typeof criticConvoPack;
}): Promise<PackBuildResult> {
  const started = Date.now();
  resetConvoPackSpendSession();
  const generate = opts.generate ?? defaultGeneratePack;
  const critic = opts.critic ?? criticConvoPack;
  const usage: PackBuildUsage[] = [];
  const user = buildUserPrompt(opts.windowDays);
  const key = windowKeyFromDays(opts.windowDays);
  const track = async (u: PackBuildUsage) => {
    usage.push(u);
  };
  let firstTryFatals: string[] = [];
  let repairNotes: string[] = [];

  let pack: ConvoPack | null = null;
  let zodFails = 0;

  const readyResult = (
    p: ConvoPack,
    extras?: { beat_repair?: boolean },
  ): PackBuildResult => {
    const build_ms = Date.now() - started;
    logBuildSummary(key, usage, build_ms, 'ready');
    return {
      pack: p,
      usage,
      failed_checks: [],
      build_ms,
      first_try_fatals: firstTryFatals,
      repair_notes: repairNotes,
      beat_repair: extras?.beat_repair,
    };
  };

  const flaggedResult = (
    p: ConvoPack,
    fatals: string[],
    extras?: { beat_repair?: boolean },
  ): PackBuildResult => {
    const flaggedPack: ConvoPack = {
      ...p,
      status: 'flagged',
      version: 'flagged',
      warnings: [...fatals, ...repairNotes],
    };
    const build_ms = Date.now() - started;
    logBuildSummary(key, usage, build_ms, 'flagged');
    return {
      pack: flaggedPack,
      usage,
      failed_checks: fatals,
      build_ms,
      first_try_fatals: firstTryFatals.length ? firstTryFatals : fatals,
      repair_notes: repairNotes,
      beat_repair: extras?.beat_repair,
    };
  };

  // --- First generate (with one zod retry, then scene-by-scene) ---
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const first = await generate({
        windowDays: opts.windowDays,
        system: buildRulesPrompt(),
        user,
        label: attempt === 0 ? 'convo-review-pack' : 'convo-review-pack-retry',
      });
      await track(first.usage);
      const norm = tryNormalize(opts.windowDays, first.data);
      if ('pack' in norm) {
        pack = norm.pack;
        break;
      }
      zodFails += 1;
      repairNotes.push(`zod_fail_${attempt + 1}: ${norm.error}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      zodFails += 1;
      repairNotes.push(`generate_fail_${attempt + 1}: ${msg}`);
      if (
        err instanceof Error &&
        (err.name === 'ConvoPackLiveRequiredError' ||
          err.name === 'ConvoPackSpendCapError')
      ) {
        return flaggedResult(
          {
            window_key: key,
            window_days: opts.windowDays,
            version: 'flagged',
            status: 'flagged',
            scenes: [],
            beats: [],
            warnings: [msg],
          },
          [msg],
        );
      }
      if (/max_tokens|truncat|Unexpected|JSON/i.test(msg)) {
        // fall through to retry / scene-by-scene
      } else if (attempt === 1) {
        break;
      }
    }
  }

  if (!pack && zodFails >= 1) {
    try {
      pack = await generateSceneByScene(
        opts.windowDays,
        user,
        generate,
        usage,
      );
      repairNotes.push('fell_back_to_scene_by_scene');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return flaggedResult(
        {
          window_key: key,
          window_days: opts.windowDays,
          version: 'flagged',
          status: 'flagged',
          scenes: [],
          beats: [],
          warnings: [],
        },
        [`generate_failed: ${msg}`, ...repairNotes],
      );
    }
  }

  if (!pack) {
    return flaggedResult(
      {
        window_key: key,
        window_days: opts.windowDays,
        version: 'flagged',
        status: 'flagged',
        scenes: [],
        beats: [],
        warnings: [],
      },
      ['generate_failed: no pack', ...repairNotes],
    );
  }

  // --- Validate + critic (first pass) ---
  let validation = validateConvoReviewPack(pack);
  let criticResult = await critic(pack);
  await track(criticResult.usage);
  let allFatals = [...validation.fatals, ...criticResult.issues];
  firstTryFatals = formatFatals(allFatals);

  if (allFatals.length === 0) {
    return readyResult({
      ...pack,
      status: 'ready',
      warnings: validation.warnings.map((w) => w.message),
    });
  }

  // --- LLM repair: beat-level if 1–3 failing beats; full pack only if 4+ ---
  let beatRepair = false;
  const firstBeatIds = distinctBeatIds(allFatals);
  const packWide =
    firstBeatIds.length === 0 && allFatals.length > 0;

  if (firstBeatIds.length >= 1 && firstBeatIds.length <= 3) {
    beatRepair = true;
    repairNotes.push(`beat_repair_first:${firstBeatIds.join(',')}`);
    try {
      pack = await runBeatLevelRepair({
        pack,
        beatIds: firstBeatIds,
        fatals: firstTryFatals,
        user,
        generate,
        usage,
      });
      repairNotes.push('beat_repair_applied');
    } catch (err) {
      repairNotes.push(
        `beat_repair_failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  } else if (packWide || firstBeatIds.length > 3) {
    repairNotes.push(
      packWide
        ? 'full_repair:pack_wide'
        : `full_repair:${firstBeatIds.length}_beats`,
    );
    try {
      const repair = await generate({
        windowDays: opts.windowDays,
        system: buildRulesPrompt(),
        user: `${user}\n\nPrevious invalid pack:\n${JSON.stringify({ scenes: pack.scenes, beats: pack.beats })}`,
        repair: firstTryFatals.join('\n'),
        label: 'convo-review-repair',
      });
      await track(repair.usage);
      const norm = tryNormalize(opts.windowDays, repair.data);
      if ('pack' in norm) {
        pack = norm.pack;
        repairNotes.push('repair_applied');
      } else {
        repairNotes.push(`repair_zod_fail: ${norm.error}`);
      }
    } catch (err) {
      repairNotes.push(
        `repair_failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // --- Validate + critic (after LLM repair) ---
  validation = validateConvoReviewPack(pack);
  criticResult = await critic(pack);
  await track(criticResult.usage);
  allFatals = [...validation.fatals, ...criticResult.issues];

  if (allFatals.length === 0) {
    return readyResult(
      {
        ...pack,
        status: 'ready',
        warnings: [
          ...repairNotes,
          ...validation.warnings.map((w) => w.message),
        ],
      },
      { beat_repair: beatRepair },
    );
  }

  // Mechanical code repair only — never invents content.
  const repaired = codeRepairConvoPack(pack);
  repairNotes.push(...repaired.notes);
  pack = repaired.pack;

  validation = validateConvoReviewPack(pack);
  criticResult = await critic(pack);
  await track(criticResult.usage);
  allFatals = [...validation.fatals, ...criticResult.issues];

  if (allFatals.length === 0) {
    return readyResult(
      {
        ...pack,
        status: 'ready',
        warnings: [
          ...repairNotes,
          ...validation.warnings.map((w) => w.message),
        ],
      },
      { beat_repair: beatRepair },
    );
  }

  // One more beat-level pass if still 1–3 failing beats
  const lateBeatIds = distinctBeatIds(allFatals);
  if (lateBeatIds.length >= 1 && lateBeatIds.length <= 3) {
    beatRepair = true;
    repairNotes.push(`beat_repair_late:${lateBeatIds.join(',')}`);
    try {
      pack = await runBeatLevelRepair({
        pack,
        beatIds: lateBeatIds,
        fatals: formatFatals(allFatals),
        user,
        generate,
        usage,
      });
      repairNotes.push('beat_repair_late_applied');
    } catch (err) {
      repairNotes.push(
        `beat_repair_late_failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    validation = validateConvoReviewPack(pack);
    criticResult = await critic(pack);
    await track(criticResult.usage);
    allFatals = [...validation.fatals, ...criticResult.issues];

    if (allFatals.length === 0) {
      return readyResult(
        {
          ...pack,
          status: 'ready',
          warnings: [
            ...repairNotes,
            ...validation.warnings.map((w) => w.message),
          ],
        },
        { beat_repair: true },
      );
    }
  }

  return flaggedResult(pack, formatFatals(allFatals), {
    beat_repair: beatRepair,
  });
}

function distinctBeatIds(
  issues: Array<{ beat_id?: string; message?: string }>,
): string[] {
  const ids = new Set<string>();
  for (const f of issues) {
    if (f.beat_id) ids.add(f.beat_id);
    else {
      const m = f.message?.match(/\b(w\d+(?:-\d+)*\.s\d+\.b\d+|w\d+\.s\d+\.b\d+|w\d+\.cb\.\w+)\b/);
      if (m?.[1]) ids.add(m[1]);
    }
  }
  return [...ids];
}

async function runBeatLevelRepair(opts: {
  pack: ConvoPack;
  beatIds: string[];
  fatals: string[];
  user: string;
  generate: GeneratePackFn;
  usage: PackBuildUsage[];
}): Promise<ConvoPack> {
  const failing = opts.pack.beats.filter((b) => opts.beatIds.includes(b.id));
  const sceneIds = [...new Set(failing.map((b) => b.scene))];
  const scenes = opts.pack.scenes.filter((s) => sceneIds.includes(s.id));
  const neighbors = opts.pack.beats.filter(
    (b) => sceneIds.includes(b.scene) && !opts.beatIds.includes(b.id),
  );

  const repairUser = `${opts.user}

TARGETED BEAT REPAIR — replace ONLY these beats (keep the same id and scene).
Fatals:
${opts.fatals.join('\n')}

Scenes:
${JSON.stringify(scenes, null, 2)}

Beats to replace:
${JSON.stringify(failing, null, 2)}

Neighbor beats in the same scenes (context only — do not rewrite):
${JSON.stringify(neighbors, null, 2)}

Return JSON: { "beats": [ ...replacements with the SAME id and scene... ] }.`;

  const result = await opts.generate({
    windowDays: opts.pack.window_days,
    system: buildRulesPrompt(),
    user: repairUser,
    repair: opts.fatals.join('\n'),
    label: 'convo-review-beat-repair',
  });
  opts.usage.push(result.usage);

  const parsed = BeatRepairOutSchema.parse(result.data);
  const byId = new Map<string, ConvoBeat>();
  for (const b of parsed.beats) {
    if (b.id) byId.set(b.id, b as ConvoBeat);
  }
  // If model omitted ids, zip by failing beat order
  if (byId.size === 0 && parsed.beats.length === opts.beatIds.length) {
    opts.beatIds.forEach((id, i) => {
      byId.set(id, parsed.beats[i] as ConvoBeat);
    });
  }

  const preserved = opts.pack.beats.map((b) => {
    const rep = byId.get(b.id);
    if (!rep) return b;
    return {
      ...rep,
      id: b.id,
      scene: b.scene || rep.scene,
    } as ConvoBeat;
  });

  return {
    ...opts.pack,
    beats: preserved,
    comebacks: deriveComebacksOnly(preserved),
  };
}

function deriveComebacksOnly(beats: ConvoBeat[]): Record<string, string> {
  const comebacks: Record<string, string> = {};
  for (const b of beats) {
    if (b.kind !== 'comeback') continue;
    for (const t of b.targets) {
      const key = t.item_id || t.pattern_id;
      if (key && !comebacks[key]) comebacks[key] = b.id;
    }
  }
  return comebacks;
}
