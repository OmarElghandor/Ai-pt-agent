import type { LessonPack } from '@/lib/v2/content/lesson';
import {
  buildLessonChatTurns,
  pickTemplate,
  type ChatScript,
  type ChatScriptLine,
  type FillerType,
} from '@/lib/v2/lessonChat';
import {
  checkChatScript as runChecks,
  type CheckChatScriptContext,
} from '@/lib/v2/lessonChat/checkChatScript';

export type ChatScriptJobInput = {
  pack: LessonPack;
  /** Authored fixed lines from day spec (verbatim). */
  authored?: ChatScript | null;
  /** Extra prompt note for the model. */
  promptNote?: string | null;
  /**
   * Optional model: given a JSON brief of transitions, returns ChatScript.
   * Tests pass a stub. Production wires an LLM. On throw → templates.
   */
  generate?: (brief: {
    transitions: Array<{ key: string; preferredType: FillerType }>;
    promptNote?: string | null;
  }) => Promise<ChatScript>;
  /** When false, skip Cloudinary bake (tests). Default true. */
  bakeAudio?: boolean;
  fetchTts?: (text: string, lang: 'ar' | 'pt') => Promise<Buffer | null>;
};

export type ChatScriptJobResult = {
  chat_script: ChatScript;
  source: 'authored' | 'model' | 'template' | 'failed_templates';
  dropped: Array<{ key: string; reason: string; eg?: string }>;
};

function preferredTypeFromKey(key: string): FillerType {
  if (key.startsWith('before:story')) return 'open';
  if (key === 'after:story') return 'after_story';
  if (key.startsWith('before:check')) return 'check_in';
  if (key === 'before:breather') return 'breather';
  if (key === 'before:pattern') return 'before_rule';
  if (key === 'before:find_image') return 'before_game';
  if (key === 'before:story_test') return 'before_replay';
  if (key === 'before:day_questions' || key.startsWith('before:question')) {
    return 'before_questions';
  }
  if (key === 'close') return 'close';
  if (key.startsWith('before:item')) return 'hook';
  return 'bridge';
}

function templateScriptForKeys(keys: string[]): ChatScript {
  const used = new Set<string>();
  const script: ChatScript = {};
  keys.forEach((key, i) => {
    // Half density: only even slots
    if (i % 2 === 1 && !key.startsWith('before:story') && key !== 'close') {
      script[key] = null;
      return;
    }
    const type = preferredTypeFromKey(key);
    const eg = pickTemplate(type, used, i);
    if (eg) {
      used.add(eg);
      script[key] = { type, eg };
    } else {
      script[key] = null;
    }
  });
  return script;
}

function buildCheckContext(
  pack: LessonPack,
  keys: string[],
): CheckChatScriptContext {
  const items = pack.items ?? [];
  const introduced: string[] = [];
  const introducedPtByKey: Record<string, string[]> = {};
  const nextMeaningByKey: Record<string, string | undefined> = {};
  const nextPtByKey: Record<string, string | undefined> = {};

  for (const key of keys) {
    introducedPtByKey[key] = [...introduced];
    const m = key.match(/^before:item:(.+)$/);
    if (m) {
      const item = items.find((i) => i.id === m[1]);
      if (item && 'tl' in item) {
        nextPtByKey[key] = String(item.tl);
        nextMeaningByKey[key] =
          'ar' in item ? String(item.ar) : undefined;
        introduced.push(String(item.tl));
      }
    }
  }

  return {
    transitionKeys: keys,
    introducedPtByKey,
    nextMeaningByKey,
    nextPtByKey,
  };
}

/**
 * Soft chat_script job (23 §5.2). Never throws for missing model —
 * falls back to templates so the day still ships.
 */
export async function runChatScriptJob(
  input: ChatScriptJobInput,
): Promise<ChatScriptJobResult> {
  const { turns } = buildLessonChatTurns({
    pack: input.pack,
    halfDensity: false,
    seed: input.pack.lesson?.day ?? 0,
  });
  const keys = [
    ...new Set(turns.map((t) => t.transitionKey).filter(Boolean)),
  ];
  const ctx = buildCheckContext(input.pack, keys);

  const maybeBake = async (script: ChatScript): Promise<ChatScript> => {
    if (input.bakeAudio === false) return script;
    try {
      const { bakeChatScriptAudio } = await import(
        '@/lib/v2/lessonChat/chatScriptAudio'
      );
      return await bakeChatScriptAudio({
        day: input.pack.lesson?.day ?? 0,
        script,
        fetchTts: input.fetchTts,
      });
    } catch {
      return script;
    }
  };

  if (input.authored && Object.keys(input.authored).length) {
    const { script, dropped } = runChecks(input.authored, ctx);
    return {
      chat_script: await maybeBake(script),
      source: 'authored',
      dropped,
    };
  }

  let raw: ChatScript = {};
  let source: ChatScriptJobResult['source'] = 'template';

  if (input.generate) {
    try {
      raw = await input.generate({
        transitions: keys.map((key) => ({
          key,
          preferredType: preferredTypeFromKey(key),
        })),
        promptNote: input.promptNote,
      });
      source = 'model';
    } catch {
      raw = templateScriptForKeys(keys);
      source = 'failed_templates';
    }
  } else {
    raw = templateScriptForKeys(keys);
    source = 'template';
  }

  const { script, dropped } = runChecks(raw, ctx);

  // Fill gaps with templates
  const used = new Set(
    Object.values(script)
      .filter((l): l is ChatScriptLine => Boolean(l?.eg))
      .map((l) => l!.eg),
  );
  for (const key of keys) {
    if (script[key]) continue;
    const type = preferredTypeFromKey(key);
    const eg = pickTemplate(type, used, keys.indexOf(key));
    if (!eg) continue;
    // Re-check single line via mini script
    const trial: ChatScript = { [key]: { type, eg } };
    const checked = runChecks(trial, {
      ...ctx,
      transitionKeys: [key],
    });
    if (checked.script[key]) {
      used.add(eg);
      script[key] = checked.script[key];
    }
  }

  return {
    chat_script: await maybeBake(script),
    source,
    dropped,
  };
}
