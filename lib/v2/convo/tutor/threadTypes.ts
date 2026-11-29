/** Conversations v5 · tutor thread stack (§3.4 / §4). */

export type TutorThreadType = 'topic' | 'howto' | 'rule' | 'chat';

export type TutorItemMove = 'teach' | 'try' | 'talk' | 'done' | 'assisted';

export type TutorThreadGoal = {
  id: string;
  move: TutorItemMove;
  /** Correct uses in the learner's own messages; done at 2 (V4). */
  correct_uses: number;
  /** «مش عارف» count on this item (assisted at 2). */
  stuck: number;
};

/** Last question the persona asked in this thread. */
export type TutorPendingPoint = {
  tl: string;
  eg?: string;
  goal_id?: string | null;
};

export type TutorThread = {
  type: TutorThreadType;
  topic_slug: string;
  title: string;
  goals: TutorThreadGoal[];
  /** Index into goals — forward only. */
  plan_pointer: number;
  /** Off-plan learner messages since last on-plan use. */
  nudge_off_plan: number;
  pending_point: TutorPendingPoint | null;
  /** Goals marked done/assisted since the last inserted talk turn (§3.3). */
  items_done_since_talk?: number;
  /** When true, next model turn is free talk (no plan beat appended). */
  pending_talk_turn?: boolean;
};

export const TUTOR_THREAD_STACK_MAX = 2;
export const TUTOR_EXPLAINED_MAX = 10;
