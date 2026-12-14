/**
 * Backward-compatible re-exports — prefer `@/lib/v2/generation/lesson/setQuestions`.
 */
export {
  TEEN_TY_PAIRS,
  parseNumberValueRef,
  numberValueRef,
  isNumberQuestionType,
  isSetQuestionType,
  resolveNumberSpeech,
  resolveSetSpeech,
  digitDistractors,
  buildNumberQuestion,
  buildSetQuestion,
  planTypesForSet,
  assembleNumberSlotQuestion,
  assembleSetSlotQuestion,
  rebuildNumberQuestionsInPack,
  rebuildSetQuestionsInPack,
  setQuestionBudget,
  pickKnownNoun,
  nounGender,
  bareNounTl,
  type SetBankItem,
  type BuildSetQuestionOpts,
  type SetQuestionType,
} from './setQuestions';

export type { SetBankItem as NumberSetBankItem } from './setQuestions';
export type { SetValue as NumberValue } from '@/lib/v2/content/items';
export type { BuildSetQuestionOpts as BuildNumberQuestionOpts } from './setQuestions';

import { planTypesForSet, type SetBankItem } from './setQuestions';

/** @deprecated Prefer planTypesForSet(set, count). */
export function planTypesForNumberSet(
  hasTlF: boolean,
  count: number,
): ReturnType<typeof planTypesForSet> {
  const fake: SetBankItem = {
    type: 'set',
    id: 'shim',
    set_type: 'number',
    ordered: true,
    tl: '',
    values: hasTlF
      ? [{ tl: 'um', ar: '١', n: 1, tl_f: 'uma' }]
      : [{ tl: 'dois', ar: '٢', n: 2 }],
  };
  return planTypesForSet(fake, count);
}
