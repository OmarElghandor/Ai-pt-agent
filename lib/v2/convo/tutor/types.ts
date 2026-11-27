/** Conversations v5 · tutor talk segment types. */

export type TutorSegmentLang = 'eg' | 'tl';

/** Same shape as coach segments (`type`) so one bubble union stays typed. */
export type TutorSegment = {
  type: TutorSegmentLang;
  text: string;
};

/** Default free-talk persona (batch-v5 §3.1). */
export const FREE_TALK_PERSONA_ID = 'nour';
