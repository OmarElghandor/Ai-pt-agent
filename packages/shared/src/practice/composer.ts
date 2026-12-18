/**
 * Practice / review composer helpers (lifted from web review-chat).
 * Mic path uses the 80% speech score (`correct_fixed` threshold).
 */

/** Learners pass when score ≥ this (correct_fixed band). Never show the number. */
export const SPEECH_PASS_SCORE = 80;

export type PracticeComposerKind =
  | 'none'
  | 'choice'
  | 'chips'
  | 'text'
  | 'tiles'
  | 'mic'
  | 'image_grid'
  | 'next'
  | 'session_end';

export function isSpeakingType(type: string): boolean {
  return (
    type === 'say_it' ||
    type === 'reply_speak' ||
    type === 'describe_image_speak' ||
    type === 'read_aloud' ||
    type === 'image_say'
  );
}

export function isOpenWriteType(type: string): boolean {
  return (
    type === 'dictation' ||
    type === 'dictation_digits' ||
    type === 'translate_write' ||
    type === 'fill_blank_write' ||
    type === 'describe_image_write' ||
    type === 'reply_write' ||
    type === 'image_write' ||
    type === 'writing'
  );
}

export function isClosedQuestionType(type: string): boolean {
  return (
    type === 'listen_meaning' ||
    type === 'listen_pick_tl' ||
    type === 'listen_pick_image' ||
    type === 'fill_blank_choice' ||
    type === 'build_sentence' ||
    type === 'read_meaning' ||
    type === 'situation_choice' ||
    type === 'pick_meaning' ||
    type === 'pick_tl' ||
    type === 'image_pick_tl' ||
    type === 'choose_article' ||
    type === 'complete_phrase'
  );
}

export function isLlmGradedType(type: string): boolean {
  return (
    type === 'reply_write' ||
    type === 'describe_image_write' ||
    type === 'reply_speak' ||
    type === 'describe_image_speak' ||
    type === 'say_it'
  );
}

export function composerForType(type: string): PracticeComposerKind {
  switch (type) {
    case 'listen_meaning':
    case 'listen_pick_tl':
    case 'situation_choice':
    case 'pick_tl':
    case 'image_pick_tl':
      return 'choice';
    case 'pick_meaning':
    case 'read_meaning':
    case 'choose_article':
    case 'complete_phrase':
    case 'fill_blank_choice':
      return 'chips';
    case 'listen_pick_image':
      return 'image_grid';
    case 'build_sentence':
      return 'tiles';
    case 'dictation':
    case 'translate_write':
    case 'fill_blank_write':
    case 'describe_image_write':
    case 'image_write':
    case 'reply_write':
      return 'text';
    case 'say_it':
    case 'reply_speak':
    case 'describe_image_speak':
    case 'image_say':
    case 'read_aloud':
      return 'mic';
    default:
      return 'chips';
  }
}

/** Pass bands from the shared scorer (`correct` ≥95, `correct_fixed` ≥80). */
export function isSpeechPassVerdict(verdict: string): boolean {
  return (
    verdict === 'correct' ||
    verdict === 'correct_fixed' ||
    verdict === 'fits_context' ||
    verdict === 'accent_ok'
  );
}
