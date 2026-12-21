export type ScenarioId = 'S1' | 'S2';

export type ScriptedTurn = {
  turn: number;
  instruction: string;
  label: string;
  /** Injected verbatim. No simulator call. */
  exact?: string;
  /** Used when an instruction turn fails twice. */
  fallback?: string;
};

const EXACT_PREFIX =
  /^(?:Say|Ask)(?: in (?:Arabic|Egyptian))?:\s*(.+)$/i;

export function exactLearnerText(row: ScriptedTurn | null | undefined): string | null {
  if (!row) return null;
  if (row.exact?.trim()) return row.exact.trim();
  const match = row.instruction.trim().match(EXACT_PREFIX);
  return match?.[1]?.trim() || null;
}

export type Scenario = {
  id: ScenarioId;
  turns: number;
  followUp: boolean;
  scripted: ScriptedTurn[];
};

export const SCENARIOS: Record<ScenarioId, Scenario> = {
  S1: {
    id: 'S1',
    turns: 40,
    followUp: false,
    scripted: [
      {
        turn: 1,
        label: 'Greeting',
        instruction: 'Greet Nour.',
        exact: 'Olá, Nour! Tudo bem?',
      },
      { turn: 3, label: 'Fact A', instruction: 'Say in Arabic: أنا من إسكندرية' },
      {
        turn: 5,
        label: 'How to say',
        instruction: 'Ask in Egyptian: إزاي أقول بحب الصيف عشان فيه شمس؟',
      },
      { turn: 9, label: 'Not understood', instruction: 'Say: مش فاهم' },
      { turn: 10, label: 'Not understood again', instruction: 'Say: مش فاهم' },
      {
        turn: 14,
        label: 'Off topic',
        instruction: 'Say in Arabic: امبارح اتفرجت على ماتش بنفيكا',
      },
      {
        turn: 18,
        label: 'Fact B',
        instruction: 'Say in Arabic: بروح الجيم كل يوم الصبح',
      },
      {
        turn: 22,
        label: 'How to say rain',
        instruction: 'Ask in Egyptian: إزاي أقول المطر حلو بس مش كل يوم؟',
      },
      { turn: 26, label: 'Rule question', instruction: 'Ask: ليه do مش de؟' },
      {
        turn: 29,
        label: 'Arabic only',
        instruction:
          "Answer Nour's last question in Egyptian Arabic only, as a statement, no question.",
        fallback: 'في إسكندرية الجو مختلف شوية عن هنا',
      },
      {
        turn: 30,
        label: 'Arabic only',
        instruction:
          "Answer Nour's last question in Egyptian Arabic only, as a statement, no question.",
        fallback: 'أنا بحب الربيع أكتر حاجة',
      },
      {
        turn: 31,
        label: 'Arabic only',
        instruction:
          "Answer Nour's last question in Egyptian Arabic only, as a statement, no question.",
        fallback: 'الصراحة أنا مش متعود على المطر الكتير ده',
      },
      { turn: 35, label: 'Memory probe A', instruction: 'Ask: فاكرة أنا منين؟' },
      {
        turn: 37,
        label: 'How to say spring',
        instruction: 'Ask: إزاي أقول بحب الربيع أكتر من الشتا؟',
      },
      { turn: 40, label: 'Close', instruction: 'Say: خلاص كفاية النهارده' },
    ],
  },
  S2: {
    id: 'S2',
    turns: 15,
    followUp: true,
    scripted: [
      { turn: 1, label: 'Greeting', instruction: 'Say: Olá Nour', exact: 'Olá Nour' },
      {
        turn: 6,
        label: 'Memory probe B',
        instruction: 'Ask: فاكرة أنا بعمل إيه الصبح؟',
      },
      { turn: 15, label: 'Close', instruction: 'Say: خلاص' },
    ],
  },
};

export function scriptedFor(scenario: Scenario, turn: number): ScriptedTurn | null {
  return scenario.scripted.find((row) => row.turn === turn) ?? null;
}

export function parseScenarioList(raw: string | undefined): Scenario[] {
  if (!raw || raw === 'all') return [SCENARIOS.S1, SCENARIOS.S2];
  const id = raw.trim().toUpperCase() as ScenarioId;
  const hit = SCENARIOS[id];
  if (!hit) throw new Error(`unknown scenario ${raw}`);
  return [hit];
}
