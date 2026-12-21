import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const V2_LESSON_STATUSES = ['draft', 'reviewed', 'published'] as const;

const v2LessonSchema = new Schema(
  {
    day: { type: Number, required: true, index: true },
    target_lang: { type: String, required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      required: true,
      enum: V2_LESSON_STATUSES,
      index: true,
    },
    data: { type: Schema.Types.Mixed, required: true },
    meta: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true, collection: 'v2_lessons' },
);

v2LessonSchema.index({ day: 1, target_lang: 1, version: 1 }, { unique: true });
v2LessonSchema.index({ day: 1, target_lang: 1, status: 1 });

const overrideFormSchema = new Schema(
  {
    tl: String,
    say: String,
    irregular: Boolean,
    stem: String,
    ending: String,
  },
  { _id: false },
);

const v2ConjugationSchema = new Schema(
  {
    lemma: { type: String, required: true, unique: true, index: true },
    target_lang: { type: String, required: true, default: 'pt-PT' },
    class: { type: String, required: true },
    meaning_ar: { type: String, required: true },
    verified: { type: Boolean, default: false },
    overrides: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: 'v2_conjugations' },
);

export type V2LessonDoc = InferSchemaType<typeof v2LessonSchema> & {
  _id: mongoose.Types.ObjectId;
};

export type V2ConjugationDoc = InferSchemaType<typeof v2ConjugationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2LessonModel(): Model<V2LessonDoc> {
  return (
    (mongoose.models.V2Lesson as Model<V2LessonDoc>) ||
    mongoose.model<V2LessonDoc>('V2Lesson', v2LessonSchema)
  );
}

export function V2ConjugationModel(): Model<V2ConjugationDoc> {
  return (
    (mongoose.models.V2Conjugation as Model<V2ConjugationDoc>) ||
    mongoose.model<V2ConjugationDoc>('V2Conjugation', v2ConjugationSchema)
  );
}

export const V2_JOB_KINDS = [
  'items',
  'story',
  'outline',
  'page',
  'critic',
  'questions',
  'micro',
  'daily_use',
  'real_world',
  'continuity',
  'assemble',
  'lang_check',
  /** Soft: teacher fillers for lesson chat mode (23). */
  'chat_script',
  'image_specs',
  'image',
  'pack_outline',
  'pack_beats',
  'pack_critic',
  'pack_lang_check',
  'pack_assemble',
  'convo_outline',
  'convo_items',
  'convo_critic',
  'convo_lang_check',
  'convo_assemble',
  'topic_angles',
  /** Conversation-review pack for a practice window (21 §7). */
  'convo_review_pack',
  /** Orchestrates lesson → gate → convo → audio for one day. */
  'prepare_day',
] as const;

export type V2JobKind = (typeof V2_JOB_KINDS)[number];

const V2_JOB_STATUSES = [
  'queued',
  'running',
  'done',
  'failed',
  'stale',
  /** Soft job finished without a usable output; deps may still proceed. */
  'skipped',
  /** Admin-paused (work-deck image drain); resume sets back to queued. */
  'paused',
  /** Waiting on a failed hard dependency; never claimed. */
  'blocked',
  /** Cancelled by admin batch cancel; finished work is kept. */
  'cancelled',
] as const;

/** Fixed failure codes for bulk generation (24 §7.2). */
export const V2_JOB_FAILURE_CODES = [
  'rate_limit',
  'timeout',
  'provider_error',
  'parse_error',
  'validation',
  'spec_lint',
  'cost_cap',
  'no_sheet',
  'killed',
  'unknown',
] as const;

export type V2JobFailureCode = (typeof V2_JOB_FAILURE_CODES)[number];

const v2JobFailureSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      enum: V2_JOB_FAILURE_CODES,
    },
    message_eg: { type: String, required: true },
    detail: { type: String, required: false },
    raw_output: { type: Schema.Types.Mixed, required: false },
    attempt: { type: Number, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const v2JobAttemptSchema = new Schema(
  {
    attempt: { type: Number, required: true },
    started_at: { type: Date, required: false },
    finished_at: { type: Date, required: false },
    input: { type: Schema.Types.Mixed, required: false },
    output: { type: Schema.Types.Mixed, required: false },
    tokens: { type: Schema.Types.Mixed, required: false },
    over_budget: { type: Boolean, required: false },
    issues: { type: Schema.Types.Mixed, required: false },
    provider: { type: String, required: false },
    model: { type: String, required: false },
    usd_estimate: { type: Number, required: false },
  },
  { _id: false },
);

const v2JobSchema = new Schema(
  {
    /** Legacy field; new jobs use kind. Kept for old generate_lesson rows. */
    type: { type: String, required: false, index: true },
    kind: {
      type: String,
      required: true,
      enum: V2_JOB_KINDS,
      index: true,
    },
    lesson_id: { type: String, required: true, index: true },
    day: { type: Number, required: true, index: true },
    target_lang: { type: String, required: true, default: 'pt-PT' },
    version: { type: Number, required: true },
    page_index: { type: Number, required: false },
    page_id: { type: String, required: false },
    /**
     * Dependency edges. Legacy bare ObjectId values are treated as hard.
     * Prefer `{ job, edge: 'hard'|'soft' }` (24 §4.1).
     */
    depends_on: { type: [Schema.Types.Mixed], default: [] },
    input_hash: { type: String, required: false },
    status: {
      type: String,
      required: true,
      enum: V2_JOB_STATUSES,
      index: true,
    },
    /** Bulk batch this job belongs to (24). */
    batch_id: { type: String, required: false, index: true },
    /** Failed hard dep that blocked this job. */
    blocked_by: {
      type: Schema.Types.ObjectId,
      ref: 'V2Job',
      required: false,
      index: true,
    },
    /** Structured failure (24 §7.2). */
    failure: { type: v2JobFailureSchema, required: false },
    /** Legacy bag; prefer first-class fields below. */
    progress: { type: Schema.Types.Mixed, required: false },
    provider: { type: String, required: false },
    model: { type: String, required: false },
    started_at: { type: Date, required: false },
    finished_at: { type: Date, required: false },
    input: { type: Schema.Types.Mixed, required: false },
    output: { type: Schema.Types.Mixed, required: false },
    handoff: { type: Schema.Types.Mixed, required: false },
    attempts: { type: [v2JobAttemptSchema], default: [] },
    tokens: { type: Schema.Types.Mixed, required: false },
    over_budget: { type: Boolean, required: false },
    usd_estimate: { type: Number, required: false },
    issues: { type: Schema.Types.Mixed, required: false },
    error: { type: String, required: false },
    lease_expires_at: { type: Date, required: false, index: true },
    /** Soft delay before a queued job may be claimed (lock-contention requeue). */
    not_before: { type: Date, required: false, index: true },
    worker_id: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_jobs' },
);

v2JobSchema.index({ status: 1, kind: 1, createdAt: 1 });
v2JobSchema.index({ lesson_id: 1, version: 1, kind: 1 });
v2JobSchema.index({ day: 1, target_lang: 1, version: 1 });
v2JobSchema.index({ batch_id: 1, status: 1, day: 1 });

export type V2JobDoc = InferSchemaType<typeof v2JobSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2JobModel(): Model<V2JobDoc> {
  // Next.js HMR keeps the first-compiled model (old type enum: generate_lesson only).
  const cached = mongoose.models.V2Job as Model<V2JobDoc> | undefined;
  if (cached) {
    const typePath = cached.schema.path('type') as
      | (mongoose.SchemaType & { enumValues?: string[] })
      | undefined;
    const kindPath = cached.schema.path('kind') as
      | (mongoose.SchemaType & { enumValues?: string[] })
      | undefined;
    const statusPath = cached.schema.path('status') as
      | (mongoose.SchemaType & { enumValues?: string[] })
      | undefined;
    const hasNewFields = Boolean(cached.schema.path('handoff'));
    const hasBatchFields = Boolean(
      cached.schema.path('batch_id') && cached.schema.path('failure'),
    );
    const statusEnums = statusPath?.enumValues;
    const staleStatusEnum =
      !Array.isArray(statusEnums) ||
      !statusEnums.includes('blocked') ||
      !statusEnums.includes('cancelled');
    const staleTypeEnum =
      Array.isArray(typePath?.enumValues) && typePath.enumValues.length > 0;
    const kindEnums = kindPath?.enumValues;
    const staleKindEnum =
      !Array.isArray(kindEnums) ||
      kindEnums.length !== V2_JOB_KINDS.length ||
      V2_JOB_KINDS.some((k) => !kindEnums.includes(k));
    if (
      staleTypeEnum ||
      !kindPath ||
      !hasNewFields ||
      !hasBatchFields ||
      staleStatusEnum ||
      staleKindEnum
    ) {
      delete (mongoose.models as Record<string, unknown>).V2Job;
      delete (mongoose.connection.models as Record<string, unknown>).V2Job;
    } else {
      return cached;
    }
  }
  return mongoose.model<V2JobDoc>('V2Job', v2JobSchema);
}

const V2_BATCH_STATUSES = [
  'running',
  'paused',
  'cancelled',
  'done',
] as const;

export type V2BatchStatus = (typeof V2_BATCH_STATUSES)[number];

const v2BatchDrainHeartbeatSchema = new Schema(
  {
    until: { type: Date, required: false },
    at: { type: Date, required: false },
  },
  { _id: false },
);

const v2BatchDayLintSchema = new Schema(
  {
    day: { type: Number, required: true },
    lint_errors: { type: [String], required: true, default: [] },
  },
  { _id: false },
);

const v2BatchSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    target_lang: { type: String, required: true, default: 'pt-PT' },
    days: { type: [Number], required: true, default: [] },
    include_images: { type: Boolean, required: true, default: true },
    status: {
      type: String,
      required: true,
      enum: V2_BATCH_STATUSES,
      default: 'running',
      index: true,
    },
    created_by: { type: String, required: false },
    cost_usd: { type: Number, required: true, default: 0 },
    estimate_usd: { type: Number, required: false },
    estimate_images: { type: Number, required: false },
    /** Days that failed lint and were not queued. */
    lint_skipped: { type: [v2BatchDayLintSchema], required: false, default: [] },
    /** Joined days that already had an active run. */
    joined_days: { type: [Number], required: false, default: [] },
    capped: { type: Boolean, required: false, default: false },
    cap_message: { type: String, required: false },
    drain_heartbeat: {
      type: new Schema(
        {
          text: { type: v2BatchDrainHeartbeatSchema, required: false },
          images: { type: v2BatchDrainHeartbeatSchema, required: false },
        },
        { _id: false },
      ),
      required: false,
    },
  },
  { timestamps: true, collection: 'v2_batches' },
);

v2BatchSchema.index({ status: 1, createdAt: -1 });

export type V2BatchDoc = InferSchemaType<typeof v2BatchSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2BatchModel(): Model<V2BatchDoc> {
  return (
    (mongoose.models.V2Batch as Model<V2BatchDoc>) ||
    mongoose.model<V2BatchDoc>('V2Batch', v2BatchSchema)
  );
}

const v2GenSampleRunSchema = new Schema(
  {
    profile: { type: String, required: true, index: true },
    started_at: { type: Date, required: true },
    finished_at: { type: Date, required: false },
    days: { type: Schema.Types.Mixed, required: true },
    issues_by_rule: { type: Schema.Types.Mixed, required: false },
    tokens_by_kind: { type: Schema.Types.Mixed, required: false },
    time_by_kind: { type: Schema.Types.Mixed, required: false },
    cost_by_kind: { type: Schema.Types.Mixed, required: false },
    over_budget_count: { type: Number, required: false },
    summary: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true, collection: 'v2_gen_sample_runs' },
);

export type V2GenSampleRunDoc = InferSchemaType<typeof v2GenSampleRunSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2GenSampleRunModel(): Model<V2GenSampleRunDoc> {
  return (
    (mongoose.models.V2GenSampleRun as Model<V2GenSampleRunDoc>) ||
    mongoose.model<V2GenSampleRunDoc>('V2GenSampleRun', v2GenSampleRunSchema)
  );
}

const v2ItemSchema = new Schema(
  {
    target_lang: { type: String, required: true, index: true },
    id: { type: String, required: true },
    type: { type: String, required: true },
    tl: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    first_day: { type: Number, required: true },
  },
  { timestamps: true, collection: 'v2_items' },
);

v2ItemSchema.index({ target_lang: 1, id: 1 }, { unique: true });

export type V2ItemDoc = InferSchemaType<typeof v2ItemSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ItemModel(): Model<V2ItemDoc> {
  return (
    (mongoose.models.V2Item as Model<V2ItemDoc>) ||
    mongoose.model<V2ItemDoc>('V2Item', v2ItemSchema)
  );
}

const v2ReportSchema = new Schema(
  {
    /** content = lesson/item; ai_reply = long-press report on AI bubble (B6). */
    kind: {
      type: String,
      required: true,
      enum: ['content', 'ai_reply'],
      default: 'content',
      index: true,
    },
    item_id: { type: String, required: false, index: true },
    question_id: { type: String, required: false, index: true },
    /** Lesson day for content reports; 0 for AI replies. */
    day: { type: Number, required: false, default: 0, index: true },
    note: { type: String, required: true },
    user_id: { type: String, required: false, index: true },
    /** AI reply fields (B6). */
    message_text: { type: String, required: false },
    session_id: { type: String, required: false, index: true },
    pair_id: { type: String, required: false, index: true },
    course_id: { type: String, required: false, index: true },
    surface: {
      type: String,
      required: false,
      enum: ['chat', 'roleplay', 'lesson', 'practice', 'other'],
    },
    status: {
      type: String,
      required: true,
      enum: ['open', 'reviewed'],
      default: 'open',
      index: true,
    },
  },
  { timestamps: true, collection: 'v2_reports' },
);

export type V2ReportDoc = InferSchemaType<typeof v2ReportSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ReportModel(): Model<V2ReportDoc> {
  return (
    (mongoose.models.V2Report as Model<V2ReportDoc>) ||
    mongoose.model<V2ReportDoc>('V2Report', v2ReportSchema)
  );
}

const skillSrsSchema = new Schema(
  {
    interval: { type: Number, required: true, default: 0 },
    dueAt: { type: Date, required: false },
    streak: { type: Number, required: true, default: 0 },
    lapses: { type: Number, required: true, default: 0 },
  },
  { _id: false },
);

const cardSrsSchema = new Schema(
  {
    interval: { type: Number, required: true, default: 0 },
    dueAt: { type: Date, required: false },
    masteryLevel: {
      type: String,
      required: true,
      enum: ['learning', 'mastered'],
      default: 'learning',
    },
    consecutiveCorrect: { type: Number, required: true, default: 0 },
    face: { type: String, required: true, default: 'recognize' },
    knowCheckDueAt: { type: Date, required: false },
  },
  { _id: false },
);

const v2ItemStateSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    item_id: { type: String, required: true, index: true },
    target_lang: { type: String, required: true, default: 'pt-PT' },
    introducedDay: { type: Number, required: true },
    usedCorrectlyIn: { type: [String], default: [] },
    levels: {
      heard: { type: Number, required: true, default: 0 },
      understood: { type: Number, required: true, default: 0 },
      said: { type: Number, required: true, default: 0 },
      used: { type: Number, required: true, default: 0 },
    },
    skills: { type: Schema.Types.Mixed, default: {} },
    card: { type: cardSrsSchema, required: true },
    lastImplicitReviewLocalDate: { type: String, required: false },
    /** Last explicit card rating local date (20 §2.4 no double review). */
    lastCardReviewLocalDate: { type: String, required: false },
    /** Work-deck sentence rotation (20 §2.2b). */
    last_sentence_index: { type: Number, required: false, min: 0, max: 1 },
    card_review_count: { type: Number, required: false, default: 0 },
    weakToolIds: { type: [String], default: [] },
    /** Per-user flashcard opt-in (real-world «+ للكروت»). */
    opt_in_card: { type: Boolean, required: false, default: false },
    /** Mastery stages (16 §6): 1 اتعرّفت … 4 اتحفظت. */
    stage: { type: Number, required: false, min: 1, max: 4, default: 1 },
    stage_at: { type: String, required: false, default: null },
    /** Answer id that caused the current stage (16 §6 / E2). */
    stage_answer_id: { type: String, required: false, default: null },
    first_recognition_at: { type: String, required: false, default: null },
    first_recall_at: { type: String, required: false, default: null },
  },
  { timestamps: true, collection: 'v2_item_state' },
);

v2ItemStateSchema.index({ user_id: 1, item_id: 1 }, { unique: true });
v2ItemStateSchema.index({ user_id: 1, 'card.dueAt': 1 });

export type V2ItemStateDoc = InferSchemaType<typeof v2ItemStateSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ItemStateModel(): Model<V2ItemStateDoc> {
  return (
    (mongoose.models.V2ItemState as Model<V2ItemStateDoc>) ||
    mongoose.model<V2ItemStateDoc>('V2ItemState', v2ItemStateSchema)
  );
}

const errorProblemLabelSchema = new Schema(
  {
    id: { type: String, required: true },
    by: { type: String, required: true, enum: ['code', 'qwen'] },
    model: { type: String, required: false },
    confidence: {
      type: String,
      required: true,
      enum: ['low', 'medium', 'high'],
    },
    at: { type: Date, required: true },
    note_tl: { type: String, required: false },
  },
  { _id: false },
);

const v2ErrorSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    item_id: { type: String, required: false, index: true },
    tool_id: { type: String, required: false, index: true },
    skill: { type: String, required: false },
    category: { type: String, required: true, index: true },
    scope: { type: String, required: true, index: true },
    wrong: { type: String, required: true },
    right: { type: String, required: true },
    at: { type: Date, required: true, default: () => new Date(), index: true },
    /** Set once by the classifier job (doc 11 §4). */
    problem: { type: errorProblemLabelSchema, required: false },
    /** Role-play mistakes (batch-rp-5); readers of word cards skip these. */
    source: { type: String, required: false, index: true },
    mistake_key: { type: String, required: false, index: true },
    prompt_tl: { type: String, required: false },
    learner_tl: { type: String, required: false },
    corrected_tl: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_errors' },
);

export type V2ErrorDoc = InferSchemaType<typeof v2ErrorSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ErrorModel(): Model<V2ErrorDoc> {
  return (
    (mongoose.models.V2Error as Model<V2ErrorDoc>) ||
    mongoose.model<V2ErrorDoc>('V2Error', v2ErrorSchema)
  );
}

const v2SessionQueueItemSchema = new Schema(
  {
    item_id: { type: String, required: true },
    bucket: {
      type: String,
      required: false,
      enum: ['recent', 'weak', 'older', 'window', 'maint'],
    },
    rating: {
      type: String,
      required: false,
      enum: ['again', 'hard', 'easy', 'know'],
    },
    rated_at: { type: Date, required: false },
  },
  { _id: false },
);

const v2SessionSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    kind: {
      type: String,
      required: true,
      enum: ['lesson', 'cards', 'questions', 'practice'],
      index: true,
    },
    local_date: { type: String, required: false, index: true },
    day: { type: Number, required: false },
    status: {
      type: String,
      required: true,
      enum: ['open', 'done'],
      default: 'open',
      index: true,
    },
    queue: { type: [v2SessionQueueItemSchema], default: [] },
    items: { type: Schema.Types.Mixed, default: [] },
    /** Practice: attempts per beat_id (server-side). */
    beat_attempts: { type: Schema.Types.Mixed, required: false },
    /** Practice: per-skill tallies for the end screen. */
    skill_counts: { type: Schema.Types.Mixed, required: false },
    tz: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_sessions' },
);

v2SessionSchema.index(
  { user_id: 1, kind: 1, local_date: 1 },
  {
    unique: true,
    partialFilterExpression: { kind: 'cards', local_date: { $type: 'string' } },
  },
);

export type V2SessionDoc = InferSchemaType<typeof v2SessionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2SessionModel(): Model<V2SessionDoc> {
  return (
    (mongoose.models.V2Session as Model<V2SessionDoc>) ||
    mongoose.model<V2SessionDoc>('V2Session', v2SessionSchema)
  );
}

const v2QuestionSchema = new Schema(
  {
    id: { type: String, required: true },
    target_lang: { type: String, required: true, default: 'pt-PT' },
    tests: { type: [String], default: [] },
    skill: { type: String, required: true },
    type: { type: String, required: true },
    origin: {
      type: String,
      required: true,
      enum: ['code', 'claude'],
      index: true,
    },
    day: { type: Number, required: false, index: true },
    prompt: { type: Schema.Types.Mixed, required: true },
    options: { type: Schema.Types.Mixed, required: false },
    answer: { type: Schema.Types.Mixed, required: false },
    accepted: { type: [String], required: false },
    tool_id: { type: String, required: false, index: true },
    disabled: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, collection: 'v2_questions' },
);

v2QuestionSchema.index({ id: 1, target_lang: 1 }, { unique: true });
v2QuestionSchema.index({ skill: 1, disabled: 1 });

export type V2QuestionDoc = InferSchemaType<typeof v2QuestionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2QuestionModel(): Model<V2QuestionDoc> {
  return (
    (mongoose.models.V2Question as Model<V2QuestionDoc>) ||
    mongoose.model<V2QuestionDoc>('V2Question', v2QuestionSchema)
  );
}

const V2_PRACTICE_QUESTION_STATUSES = ['active', 'flagged', 'retired'] as const;

/** Shared code-built practice questions (16 §9.1). Not user-keyed. */
const v2PracticeQuestionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    builder_version: { type: String, required: true, index: true },
    target_lang: { type: String, required: true, default: 'pt-PT', index: true },
    type: { type: String, required: true, index: true },
    skill: { type: String, required: true },
    tests: {
      item_ids: { type: [String], default: [] },
      pattern_ids: { type: [String], default: [] },
      problem_ids: { type: [String], default: [] },
    },
    lesson_day: { type: Number, required: false, index: true },
    status: {
      type: String,
      required: true,
      enum: V2_PRACTICE_QUESTION_STATUSES,
      default: 'active',
      index: true,
    },
    content: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true, collection: 'v2_practice_questions' },
);

export type V2PracticeQuestionDoc = InferSchemaType<
  typeof v2PracticeQuestionSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2PracticeQuestionsModel(): Model<V2PracticeQuestionDoc> {
  return (
    (mongoose.models.V2PracticeQuestion as Model<V2PracticeQuestionDoc>) ||
    mongoose.model<V2PracticeQuestionDoc>(
      'V2PracticeQuestion',
      v2PracticeQuestionSchema,
    )
  );
}

const V2_ANSWER_SOURCES = [
  'review',
  'lesson',
  'grammar_check',
  'micro',
  'find_image',
  'cards',
  'roleplay',
  'convo',
  'free_chat',
  'nour_session',
] as const;

/** Append-only answer log (16 §9.2). User-keyed — joins A5. */
const v2AnswerSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    local_date: { type: String, required: true, index: true },
    answer_id: { type: String, required: true, unique: true, index: true },
    question_id: { type: String, required: true, index: true },
    question_version: { type: String, required: true },
    source: {
      type: String,
      required: true,
      enum: V2_ANSWER_SOURCES,
      index: true,
    },
    session_id: { type: String, required: false, index: true },
    round: { type: Number, required: false },
    step_index: { type: Number, required: false },
    attempt: { type: Number, required: true, default: 1 },
    first_try: { type: Boolean, required: true },
    answer: { type: Schema.Types.Mixed, required: true },
    verdict: {
      type: String,
      required: true,
      enum: [
        'correct',
        'correct_fixed',
        'near_miss',
        'wrong',
        'unclear',
        'self_rated',
      ],
    },
    hint_used: { type: Boolean, required: true, default: false },
    skill: { type: String, required: false, index: true },
    tests: {
      item_ids: { type: [String], default: [] },
      pattern_ids: { type: [String], default: [] },
    },
    lesson_day: { type: Number, required: false, index: true },
    window_position: { type: Number, required: false },
    error_id: { type: String, required: false, index: true },
    time_ms: { type: Number, required: true, default: 0 },
    stage_moves: {
      type: [
        {
          item_id: { type: String, required: true },
          from: { type: Number, required: true },
          to: { type: Number, required: true },
          answer_id: { type: String, required: false },
        },
      ],
      default: [],
    },
    /** Shared scorer (22) — never shown to the learner. */
    score: { type: Number, required: false },
    score_errors: { type: Schema.Types.Mixed, required: false },
    input_mode: {
      type: String,
      required: false,
      enum: ['spoken', 'typed'],
    },
    corrected_tl: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_answers' },
);

v2AnswerSchema.index({ user_id: 1, createdAt: -1 });
v2AnswerSchema.index({ user_id: 1, question_id: 1 });
v2AnswerSchema.index({ user_id: 1, skill: 1, local_date: 1 });
v2AnswerSchema.index({ user_id: 1, lesson_day: 1 });
v2AnswerSchema.index({ question_id: 1, first_try: 1 });

export type V2AnswerDoc = InferSchemaType<typeof v2AnswerSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2AnswersModel(): Model<V2AnswerDoc> {
  return (
    (mongoose.models.V2Answer as Model<V2AnswerDoc>) ||
    mongoose.model<V2AnswerDoc>('V2Answer', v2AnswerSchema)
  );
}

const v2AnswerIdempotencySchema = new Schema(
  {
    answer_id: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    verdict: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true, collection: 'v2_answer_idempotency' },
);

export type V2AnswerIdempotencyDoc = InferSchemaType<
  typeof v2AnswerIdempotencySchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2AnswerIdempotencyModel(): Model<V2AnswerIdempotencyDoc> {
  return (
    (mongoose.models.V2AnswerIdempotency as Model<V2AnswerIdempotencyDoc>) ||
    mongoose.model<V2AnswerIdempotencyDoc>(
      'V2AnswerIdempotency',
      v2AnswerIdempotencySchema,
    )
  );
}

/** Deterministic scorer cache: (beat_id, pack_version, norm_answer, input_mode). */
const v2ScoreCacheSchema = new Schema(
  {
    beat_id: { type: String, required: true },
    pack_version: { type: String, required: true },
    norm_answer: { type: String, required: true },
    input_mode: {
      type: String,
      required: true,
      enum: ['spoken', 'typed'],
    },
    band: { type: String, required: true },
    score: { type: Number, required: false },
    score_errors: { type: Schema.Types.Mixed, required: true },
    corrected_tl: { type: String, required: false },
    feedback_eg: { type: String, required: false },
    path: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_score_cache' },
);

v2ScoreCacheSchema.index(
  { beat_id: 1, pack_version: 1, norm_answer: 1, input_mode: 1 },
  { unique: true },
);

export type V2ScoreCacheDoc = InferSchemaType<typeof v2ScoreCacheSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ScoreCacheModel(): Model<V2ScoreCacheDoc> {
  return (
    (mongoose.models.V2ScoreCache as Model<V2ScoreCacheDoc>) ||
    mongoose.model<V2ScoreCacheDoc>('V2ScoreCache', v2ScoreCacheSchema)
  );
}

const V2_PACK_STATUSES = ['draft', 'reviewed', 'published'] as const;

const v2PackSchema = new Schema(
  {
    day: { type: Number, required: true, index: true },
    target_lang: { type: String, required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      required: true,
      enum: V2_PACK_STATUSES,
      index: true,
    },
    data: { type: Schema.Types.Mixed, required: true },
    meta: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true, collection: 'v2_packs' },
);

v2PackSchema.index({ day: 1, target_lang: 1, version: 1 }, { unique: true });
v2PackSchema.index({ day: 1, target_lang: 1, status: 1 });

export type V2PackDoc = InferSchemaType<typeof v2PackSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2PackModel(): Model<V2PackDoc> {
  return (
    (mongoose.models.V2Pack as Model<V2PackDoc>) ||
    mongoose.model<V2PackDoc>('V2Pack', v2PackSchema)
  );
}

const V2_CONVO_PACK_STATUSES = ['draft', 'reviewed', 'published'] as const;

const v2ConvoPackSchema = new Schema(
  {
    day: { type: Number, required: true, index: true },
    target_lang: { type: String, required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      required: true,
      enum: V2_CONVO_PACK_STATUSES,
      index: true,
    },
    data: { type: Schema.Types.Mixed, required: true },
    meta: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true, collection: 'v2_convo_packs' },
);

v2ConvoPackSchema.index(
  { day: 1, target_lang: 1, version: 1 },
  { unique: true },
);
v2ConvoPackSchema.index({ day: 1, target_lang: 1, status: 1 });

export type V2ConvoPackDoc = InferSchemaType<typeof v2ConvoPackSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ConvoPackModel(): Model<V2ConvoPackDoc> {
  return (
    (mongoose.models.V2ConvoPack as Model<V2ConvoPackDoc>) ||
    mongoose.model<V2ConvoPackDoc>('V2ConvoPack', v2ConvoPackSchema)
  );
}

/**
 * Conversation-review packs (21): shared per window key.
 * Separate collection — legacy `v2_convo_packs` is day-keyed tutor packs.
 */
const V2_CONVO_REVIEW_STATUSES = [
  'ready',
  'flagged',
  'flagged_attempt',
  'building',
  'draft',
] as const;

/** Live pack statuses — at most one doc per window_key (partial unique index). */
export const V2_CONVO_REVIEW_LIVE_STATUSES = [
  'ready',
  'flagged',
  'building',
] as const;

const v2ConvoReviewPackSchema = new Schema(
  {
    window_key: { type: String, required: true, index: true },
    window_days: { type: [Number], required: true },
    version: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: V2_CONVO_REVIEW_STATUSES,
      index: true,
    },
    scenes: { type: Schema.Types.Mixed, required: true },
    beats: { type: Schema.Types.Mixed, required: true },
    comebacks: { type: Schema.Types.Mixed, required: false, default: {} },
    warnings: { type: [String], required: false, default: [] },
    build_usage: { type: Schema.Types.Mixed, required: false },
    build_cost_usd: { type: Number, required: false },
    attempted_at: { type: Date, required: false },
  },
  { timestamps: true, collection: 'v2_convo_review_packs' },
);

// One live row per window (ready | flagged | building). Many flagged_attempt OK.
v2ConvoReviewPackSchema.index(
  { window_key: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['ready', 'flagged', 'building'] },
    },
    name: 'v2_convo_review_live_window_unique',
  },
);

export type V2ConvoReviewPackDoc = InferSchemaType<
  typeof v2ConvoReviewPackSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ConvoReviewPackModel(): Model<V2ConvoReviewPackDoc> {
  return (
    (mongoose.models.V2ConvoReviewPack as Model<V2ConvoReviewPackDoc>) ||
    mongoose.model<V2ConvoReviewPackDoc>(
      'V2ConvoReviewPack',
      v2ConvoReviewPackSchema,
    )
  );
}

/**
 * Per-learner conversation-review session (21 §5).
 * Separate from tutor `v2_convo_sessions`.
 */
const V2_CONVO_REVIEW_SESSION_STATUSES = ['open', 'done', 'building'] as const;

const v2ConvoReviewSessionSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    local_date: { type: String, required: true, index: true },
    window_key: { type: String, required: true, index: true },
    pack_version: { type: String, required: true },
    beat_order: { type: [String], required: true, default: [] },
    current_beat_index: { type: Number, required: true, default: 0 },
    attempts: { type: Schema.Types.Mixed, required: false, default: {} },
    slots: { type: Schema.Types.Mixed, required: false, default: {} },
    results: { type: Schema.Types.Mixed, required: false, default: {} },
    missed_targets: { type: [String], required: false, default: [] },
    previous_answer: { type: String, required: false, default: '' },
    learner_name: { type: String, required: false, default: 'Omar' },
    learner_gender: {
      type: String,
      required: false,
      enum: ['m', 'f'],
      default: 'm',
    },
    status: {
      type: String,
      required: true,
      enum: V2_CONVO_REVIEW_SESSION_STATUSES,
      default: 'open',
    },
    resume_beat_id: { type: String, required: false },
    /** Scene that already showed a courtesy tip this session (22 §4.2). */
    courtesy_tip_scene_id: { type: String, required: false },
    /** Successful passes — used for periodic ack cadence. */
    pass_count: { type: Number, required: false, default: 0 },
  },
  { timestamps: true, collection: 'v2_convo_review_sessions' },
);

v2ConvoReviewSessionSchema.index(
  { user_id: 1, local_date: 1 },
  { unique: true },
);

export type V2ConvoReviewSessionDoc = InferSchemaType<
  typeof v2ConvoReviewSessionSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ConvoReviewSessionModel(): Model<V2ConvoReviewSessionDoc> {
  return (
    (mongoose.models.V2ConvoReviewSession as Model<V2ConvoReviewSessionDoc>) ||
    mongoose.model<V2ConvoReviewSessionDoc>(
      'V2ConvoReviewSession',
      v2ConvoReviewSessionSchema,
    )
  );
}

const V2_STORY_STATUSES = ['draft', 'ready', 'published', 'failed'] as const;

const v2StorySchema = new Schema(
  {
    id: { type: String, required: true, index: true },
    day: { type: Number, required: true, index: true },
    target_lang: { type: String, required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      required: true,
      enum: V2_STORY_STATUSES,
      index: true,
    },
    cast: { type: Schema.Types.Mixed, required: true },
    setting: { type: String, required: true },
    lines: { type: Schema.Types.Mixed, required: true },
    image_spec: { type: Schema.Types.Mixed, required: false },
    /** Denormalized ready scene image { key, url }. */
    image: { type: Schema.Types.Mixed, required: false },
    scenes: { type: Schema.Types.Mixed, required: false },
    is_weekly: { type: Boolean, required: false },
    after_questions: { type: Schema.Types.Mixed, required: false },
    reading: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true, collection: 'v2_stories' },
);

v2StorySchema.index({ id: 1, version: 1 }, { unique: true });
v2StorySchema.index({ day: 1, target_lang: 1, version: 1 }, { unique: true });
v2StorySchema.index({ day: 1, target_lang: 1, status: 1 });

export type V2StoryDoc = InferSchemaType<typeof v2StorySchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2StoryModel(): Model<V2StoryDoc> {
  return (
    (mongoose.models.V2Story as Model<V2StoryDoc>) ||
    mongoose.model<V2StoryDoc>('V2Story', v2StorySchema)
  );
}

const V2_IMAGE_STATUSES = [
  'missing',
  'queued',
  'generating',
  'ready',
  'flagged',
  'failed',
  'blocked',
] as const;

const v2ImageSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    kind: {
      type: String,
      required: false,
      enum: ['character_ref', 'style_anchor', 'content'],
      index: true,
    },
    type: { type: String, required: false },
    spec: { type: Schema.Types.Mixed, required: false },
    prompt: { type: String, required: false },
    /** Admin-edited scene description; wins over core-items authored prompt. */
    prompt_override: { type: String, required: false },
    /** How the last generate assembled the scene description. */
    prompt_source: {
      type: String,
      required: false,
      enum: ['authored', 'generated', 'override'],
    },
    status: {
      type: String,
      required: true,
      enum: V2_IMAGE_STATUSES,
      default: 'missing',
      index: true,
    },
    url: { type: String, required: false },
    public_id: { type: String, required: false },
    cloudinary_version: { type: Number, required: false },
    qa: { type: Schema.Types.Mixed, required: false },
    /**
     * Level cards (22 §11): failing QA checks while status stays ready.
     * Omar reviews via «راجعها»; may push to v2_image_failures manually.
     */
    qa_note: { type: Schema.Types.Mixed, required: false },
    cost_usd: { type: Number, required: false, default: 0 },
    /** Append-only paid attempts (image API + Haiku QA). */
    attempts: {
      type: [
        {
          at: { type: Date, required: true },
          model: { type: String, required: false },
          size: { type: String, required: false },
          quality: { type: String, required: false },
          endpoint: {
            type: String,
            required: false,
            enum: ['edits', 'generations'],
          },
          usage: { type: Schema.Types.Mixed, required: false },
          cost_usd: { type: Number, required: false, default: 0 },
          qa_cost_usd: { type: Number, required: false, default: 0 },
          qa_ok: { type: Boolean, required: false },
          reason: { type: String, required: false },
        },
      ],
      default: [],
    },
    version: { type: Number, required: false, default: 1 },
    used_by: { type: [String], required: false, default: [] },
    reason: { type: String, required: false },
    generating_started_at: { type: Date, required: false },
  },
  { timestamps: true, collection: 'v2_images' },
);

v2ImageSchema.index({ status: 1, kind: 1 });
v2ImageSchema.index({ qa_note: 1 }, { sparse: true });

export type V2ImageDoc = InferSchemaType<typeof v2ImageSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ImageModel(): Model<V2ImageDoc> {
  return (
    (mongoose.models.V2Image as Model<V2ImageDoc>) ||
    mongoose.model<V2ImageDoc>('V2Image', v2ImageSchema)
  );
}

/**
 * Manual / provider failures for level (and later lesson) images (22 §11).
 * QA fails do not auto-insert here — only «ضيفها للفاشلة» or provider/upload errors.
 */
const v2ImageFailureSchema = new Schema(
  {
    key: { type: String, required: true, index: true },
    reason: {
      type: String,
      required: true,
      enum: ['provider_error', 'upload_error', 'qa_failed'],
    },
    qa_note: { type: Schema.Types.Mixed, required: false },
    url: { type: String, required: false },
    prompt: { type: String, required: false },
    model: { type: String, required: false },
    error_message: { type: String, required: false },
    attempt_count: { type: Number, required: true, default: 1 },
    item_ids: { type: [String], required: false, default: [] },
  },
  { timestamps: true, collection: 'v2_image_failures' },
);

v2ImageFailureSchema.index({ key: 1 }, { unique: true });

export type V2ImageFailureDoc = InferSchemaType<typeof v2ImageFailureSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ImageFailureModel(): Model<V2ImageFailureDoc> {
  return (
    (mongoose.models.V2ImageFailure as Model<V2ImageFailureDoc>) ||
    mongoose.model<V2ImageFailureDoc>('V2ImageFailure', v2ImageFailureSchema)
  );
}

/** Per-level (and work-deck) scene image batch (21 §8.3; work scope 2026-12-13). */
const v2LevelsImageBatchSchema = new Schema(
  {
    level: {
      type: String,
      required: true,
      enum: ['A1', 'A2', 'B1', 'work'],
    },
    status: {
      type: String,
      required: true,
      enum: ['running', 'paused', 'done'],
      default: 'running',
    },
    total: { type: Number, required: true, default: 0 },
    done: { type: Number, required: true, default: 0 },
    failed: { type: Number, required: true, default: 0 },
    cost_usd: { type: Number, required: true, default: 0 },
    /** 0 = first pass; 1 = already ran one retry of failed keys. */
    retry_pass: { type: Number, required: true, default: 0 },
    keys: { type: [String], required: false, default: [] },
    failed_keys: { type: [String], required: false, default: [] },
    worker_id: { type: String, required: false },
    /** Drain lock — short rolling lease while a drain worker is active (22 §9). */
    draining_until: { type: Date, required: false },
    /** after() still enqueuing — UI busy flag, not a drain mutex. */
    pending_enqueue: { type: Boolean, required: false, default: false },
    /** Force-regenerate every key when orphan/continue re-enqueues. */
    force: { type: Boolean, required: false, default: false },
    started_at: { type: Date, required: false },
    finished_at: { type: Date, required: false },
  },
  { timestamps: true, collection: 'v2_levels_image_batches' },
);

v2LevelsImageBatchSchema.index(
  { level: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['running', 'paused'] } },
  },
);

export type V2LevelsImageBatchDoc = InferSchemaType<
  typeof v2LevelsImageBatchSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2LevelsImageBatchModel(): Model<V2LevelsImageBatchDoc> {
  return (
    (mongoose.models.V2LevelsImageBatch as Model<V2LevelsImageBatchDoc>) ||
    mongoose.model<V2LevelsImageBatchDoc>(
      'V2LevelsImageBatch',
      v2LevelsImageBatchSchema,
    )
  );
}

/** Conversation sessions — separate from practice-shaped `v2_sessions` (09 §10). */
const v2ConvoSessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    user_id: { type: String, required: true, index: true },
    module: {
      type: String,
      required: true,
      enum: ['lesson', 'free'],
      default: 'lesson',
    },
    pack_id: { type: String, required: true, index: true },
    topic_id: { type: String, required: false, default: null, index: true },
    character_id: { type: String, required: false, default: null },
    thread_index: { type: Number, required: false, default: 0 },
    free_step: {
      type: Schema.Types.Mixed,
      required: false,
      default: { kind: 'ask' },
    },
    threads_done: { type: [String], required: false, default: [] },
    last_line_id: { type: String, required: false, default: null },
    assisted: { type: Boolean, required: false, default: false },
    off_topic_streak: { type: Number, required: false, default: 0 },
    paused_for_pack_id: { type: String, required: false, default: null },
    rungs: { type: Schema.Types.Mixed, required: true, default: {} },
    help_ladder: {
      type: Schema.Types.Mixed,
      required: true,
      default: { question_id: null, step: 0, attempts: 0 },
    },
    current_group: { type: Number, required: true, default: 1 },
    candidate_history: { type: [String], default: [] },
    last_exchanges: { type: Schema.Types.Mixed, default: [] },
    pending_question: { type: Schema.Types.Mixed, default: null },
    pending_frame: { type: Schema.Types.Mixed, required: false, default: null },
    facts: { type: [String], default: [] },
    suggested_words: { type: [String], default: [] },
    status: {
      type: String,
      required: true,
      enum: ['open', 'done'],
      default: 'open',
      index: true,
    },
    phase: {
      type: String,
      required: true,
      enum: ['teaching', 'recap', 'closing'],
      default: 'teaching',
    },
    correct_streak: { type: Number, required: true, default: 0 },
    struggled: { type: Schema.Types.Mixed, required: true, default: {} },
    said_once: { type: Schema.Types.Mixed, required: true, default: {} },
    coach_recent_ids: { type: [String], required: true, default: [] },
    recap_done_ids: { type: [String], required: true, default: [] },
    survival_used: { type: Number, required: true, default: 0 },
    learner_lines: { type: [String], required: false, default: [] },
    recasts: { type: Schema.Types.Mixed, required: false, default: [] },
    coach_phrase: { type: Schema.Types.Mixed, required: false, default: null },
    open_turns: { type: Number, required: false, default: 0 },
    open_fallbacks: { type: Number, required: false, default: 0 },
    last_pack_reaction_tl: { type: String, required: false, default: null },
    goals: { type: Schema.Types.Mixed, required: false, default: [] },
    current_goal: { type: String, required: false, default: null },
    turns_on_goal: { type: Number, required: false, default: 0 },
    scene: { type: Schema.Types.Mixed, required: false, default: null },
    lesson_day: { type: Number, required: false, default: null },
    topic_locked: { type: Boolean, required: false, default: false },
    learner_level: { type: Number, required: false, default: null },
    teaching_mode: { type: Boolean, required: false, default: false },
    teach_shown_for: { type: String, required: false, default: null },
    goal_tier: {
      type: String,
      required: false,
      enum: ['core', 'extended', 'free'],
      default: 'core',
    },
    /** v5 tutor thread stack (max 2). */
    threads: { type: Schema.Types.Mixed, required: false, default: [] },
    active_thread: { type: Number, required: false, default: 0 },
    explained: { type: [String], required: false, default: [] },
    persona_id: { type: String, required: false, default: null },
  },
  { timestamps: true, collection: 'v2_convo_sessions', _id: false },
);

v2ConvoSessionSchema.index(
  { user_id: 1, pack_id: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'open' },
  },
);

export type V2ConvoSessionDoc = InferSchemaType<typeof v2ConvoSessionSchema> & {
  _id: string;
};

export function V2ConvoSessionModel(): Model<V2ConvoSessionDoc> {
  return (
    (mongoose.models.V2ConvoSession as Model<V2ConvoSessionDoc>) ||
    mongoose.model<V2ConvoSessionDoc>('V2ConvoSession', v2ConvoSessionSchema)
  );
}

/** Free-chat v6 sessions (natural Nour chat — separate from tutor/role-play). */
const v2ChatLessonItemSchema = new Schema(
  {
    tl: { type: String, required: true },
    eg: { type: String, required: true },
  },
  { _id: false },
);

const v2ChatLessonTaskSchema = new Schema(
  {
    eg: { type: String, required: true },
    // string or { tl, extra?, gender? } — plain Array avoids String cast
    accepted_tl: { type: Array, required: true },
    item_indexes: { type: [Number], required: true },
  },
  { _id: false },
);

const v2ChatLessonPlanSchema = new Schema(
  {
    topic_eg: { type: String, required: true },
    title_eg: { type: String, required: true },
    items: { type: [v2ChatLessonItemSchema], required: true },
    tasks: { type: [v2ChatLessonTaskSchema], required: true },
    /** Legacy; never used to switch topic. */
    suggested_next_topic_eg: { type: String, required: false },
  },
  { _id: false },
);

const v2ChatLessonResultSchema = new Schema(
  {
    task_index: { type: Number, required: true },
    ok: { type: Boolean, required: true },
    attempts: { type: Number, required: true },
    last_verdict: { type: String, required: false },
  },
  { _id: false },
);

const v2ChatLessonSchema = new Schema(
  {
    status: {
      type: String,
      required: true,
      enum: ['active', 'paused', 'done'],
    },
    plan: { type: v2ChatLessonPlanSchema, required: true },
    step: {
      type: String,
      required: true,
      enum: ['teach', 'task1', 'task2', 'task3', 'done'],
    },
    task_index: { type: Number, required: true, default: -1 },
    attempts: { type: Number, required: true, default: 0 },
    off_task_streak: { type: Number, required: true, default: 0 },
    chat_away_streak: { type: Number, required: true, default: 0 },
    results: { type: [v2ChatLessonResultSchema], required: true, default: [] },
    taught_items: {
      type: [v2ChatLessonItemSchema],
      required: true,
      default: [],
    },
    pending_next_plan: {
      type: v2ChatLessonPlanSchema,
      required: false,
      default: null,
    },
    block_index: { type: Number, required: true, default: 0 },
    bank_topic_id: { type: String, required: false, default: null },
    repeat: {
      type: new Schema(
        {
          target_tl: { type: String, required: true },
          attempts: { type: Number, required: true, default: 0 },
          original: { type: String, required: true },
          changes: {
            type: [
              {
                // Allow insert markers (empty learner word → '…')
                from: { type: String, required: true, default: '…' },
                to: { type: String, required: true },
              },
            ],
            required: true,
            default: [],
          },
        },
        { _id: false },
      ),
      required: false,
      default: null,
    },
    last_verdict: { type: String, required: false },
    last_verdict_source: { type: String, required: false },
  },
  { _id: false },
);

const v2ChatSessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    user_id: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['open', 'closed'],
      default: 'open',
      index: true,
    },
    /** free = كلام حر; custom = دروس مخصصة (§0). */
    mode: {
      type: String,
      required: true,
      enum: ['free', 'custom'],
      default: 'free',
      index: true,
    },
    messages: {
      type: [
        {
          role: { type: String, required: true, enum: ['user', 'assistant'] },
          text: { type: String, required: true },
          at: { type: String, required: true },
        },
      ],
      required: true,
      default: [],
    },
    /** UTC YYYY-MM-DD for the daily learner-message counter. */
    day_key: { type: String, required: true, index: true },
    day_learner_count: { type: Number, required: true, default: 0 },
    /** Free-talk explain turns that used the teach SKU today (UTC day_key). */
    day_teach_count: { type: Number, required: true, default: 0 },
    /** Code-owned lesson (§3.2c); null/absent when none. Custom mode only. */
    lesson: { type: v2ChatLessonSchema, required: false, default: null },
    /** Survives quit — «نكمل» resumes next bank block. */
    last_bank_topic_id: { type: String, required: false, default: null },
    last_bank_block_index: { type: Number, required: false, default: null },
    /** Block-complete filler ids used this session. */
    used_filler_ids: { type: [String], required: false, default: [] },
    /** Free-talk: last explained item + learner intent for follow-ups. */
    last_explained: {
      type: {
        item: { type: String, required: true },
        learner_wanted: { type: String, required: true },
      },
      required: false,
      default: null,
    },
  },
  { timestamps: true, collection: 'v2_chat_sessions', _id: false },
);

/** One open session per user per mode (§0). */
v2ChatSessionSchema.index(
  { user_id: 1, mode: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'open' },
  },
);

export type V2ChatSessionDoc = InferSchemaType<typeof v2ChatSessionSchema> & {
  _id: string;
};

export function V2ChatSessionModel(): Model<V2ChatSessionDoc> {
  return (
    (mongoose.models.V2ChatSession as Model<V2ChatSessionDoc>) ||
    mongoose.model<V2ChatSessionDoc>('V2ChatSession', v2ChatSessionSchema)
  );
}

/** Nour-led session state (§4.3). User-keyed. */
const v2NourSessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    user_id: { type: String, required: true, index: true },
    topic: { type: String, required: true, index: true },
    layer_index: { type: Number, required: true, default: 0 },
    messages: { type: Schema.Types.Mixed, required: true, default: [] },
    status: {
      type: String,
      required: true,
      enum: ['active', 'closed'],
      default: 'active',
    },
    word_facts: { type: Schema.Types.Mixed, required: true, default: [] },
    corrections: { type: Schema.Types.Mixed, required: true, default: [] },
    events: { type: Schema.Types.Mixed, required: true, default: [] },
    notebook: { type: Schema.Types.Mixed, required: true },
    metrics: { type: Schema.Types.Mixed, required: true, default: [] },
    director_logs: { type: Schema.Types.Mixed, required: true, default: [] },
    drops: { type: Schema.Types.Mixed, required: true, default: [] },
    end_summary: { type: Schema.Types.Mixed, required: false, default: null },
    day_key: { type: String, required: true, index: true },
    day_learner_count: { type: Number, required: true, default: 0 },
    nour_reply_count: { type: Number, required: true, default: 0 },
    not_understood_in_block: { type: Number, required: true, default: 0 },
    arabic_only_streak: { type: Number, required: true, default: 0 },
    last_director_message_index: { type: Number, required: true, default: 0 },
    pending_director: { type: Schema.Types.Mixed, required: false, default: null },
    pending_director_decision: {
      type: String,
      required: false,
      default: null,
    },
    pending_director_log: {
      type: Schema.Types.Mixed,
      required: false,
      default: null,
    },
    director_skip_streak: { type: Number, required: true, default: 0 },
    recall_armed_at: { type: Number, required: false, default: null },
    weak_points_written: { type: Boolean, required: true, default: false },
    follow_up: { type: Boolean, required: true, default: false },
    blocks_in_layer: { type: Number, required: false, default: 0 },
    opening_diag: { type: Schema.Types.Mixed, required: false, default: null },
    last_build_tl: { type: String, required: false, default: null },
    last_early_director_turn: { type: Number, required: false, default: null },
    truncated_count: { type: Number, required: false, default: 0 },
  },
  { timestamps: true, collection: 'v2_nour_sessions', _id: false },
);

export type V2NourSessionDoc = InferSchemaType<typeof v2NourSessionSchema> & {
  _id: string;
};

export function V2NourSessionModel(): Model<V2NourSessionDoc> {
  return (
    (mongoose.models.V2NourSession as Model<V2NourSessionDoc>) ||
    mongoose.model<V2NourSessionDoc>('V2NourSession', v2NourSessionSchema)
  );
}

/** Follow-up notebook, one per user × topic. */
const v2NourNotebookSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    topic: { type: String, required: true, index: true },
    learner_facts: { type: Schema.Types.Mixed, required: true, default: [] },
    word_facts: { type: Schema.Types.Mixed, required: true, default: [] },
    weak_points: { type: [String], required: true, default: [] },
    where_we_stopped: { type: String, required: true, default: '' },
    last_session_id: { type: String, required: true },
    last_layer_id: { type: String, required: false, default: '' },
    learner_sentences: { type: [String], required: false, default: [] },
  },
  { timestamps: true, collection: 'v2_nour_notebooks' },
);
v2NourNotebookSchema.index({ user_id: 1, topic: 1 }, { unique: true });

export type V2NourNotebookDoc = InferSchemaType<typeof v2NourNotebookSchema>;

export function V2NourNotebookModel(): Model<V2NourNotebookDoc> {
  return (
    (mongoose.models.V2NourNotebook as Model<V2NourNotebookDoc>) ||
    mongoose.model<V2NourNotebookDoc>('V2NourNotebook', v2NourNotebookSchema)
  );
}

/** Cached generated free-talk goals per language × topic slug (v3 V7 + F5 lesson.day-N). */
const v2ConvoGoalBankSchema = new Schema(
  {
    target_lang: { type: String, required: true, index: true },
    topic_slug: { type: String, required: true, index: true },
    /** Bump via GOAL_BANK_CACHE_VERSION so old banks miss without manual deletes. */
    cache_version: { type: Number, required: true, default: 1, index: true },
    goals: { type: Schema.Types.Mixed, required: true, default: [] },
    /** Full lesson-day bank (opening, intro, asks, closing) when topic_slug is lesson.day-N. */
    bank: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true, collection: 'v2_convo_goal_banks' },
);

v2ConvoGoalBankSchema.index(
  { target_lang: 1, topic_slug: 1, cache_version: 1 },
  { unique: true },
);

export type V2ConvoGoalBankDoc = InferSchemaType<
  typeof v2ConvoGoalBankSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ConvoGoalBankModel(): Model<V2ConvoGoalBankDoc> {
  return (
    (mongoose.models.V2ConvoGoalBank as Model<V2ConvoGoalBankDoc>) ||
    mongoose.model<V2ConvoGoalBankDoc>(
      'V2ConvoGoalBank',
      v2ConvoGoalBankSchema,
    )
  );
}

/** Free-chat angle bank per language × topic (09 §10 / T7.1). */
const v2TopicAnglesSchema = new Schema(
  {
    target_lang: { type: String, required: true, index: true },
    topic_id: { type: String, required: true, index: true },
    version: { type: Number, required: true, min: 1, default: 1 },
    angles: { type: Schema.Types.Mixed, required: true, default: [] },
  },
  { timestamps: true, collection: 'v2_topic_angles' },
);

v2TopicAnglesSchema.index(
  { target_lang: 1, topic_id: 1, version: 1 },
  { unique: true },
);

export type V2TopicAnglesDoc = InferSchemaType<typeof v2TopicAnglesSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2TopicAnglesModel(): Model<V2TopicAnglesDoc> {
  return (
    (mongoose.models.V2TopicAngles as Model<V2TopicAnglesDoc>) ||
    mongoose.model<V2TopicAnglesDoc>('V2TopicAngles', v2TopicAnglesSchema)
  );
}

/** Topic requests — free unmatched (09) or Learn «موضوع جديد» (Batch 10 D6). */
const v2TopicRequestSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    query_eg: { type: String, required: true },
    session_id: { type: String, required: false },
    mode: {
      type: String,
      required: false,
      enum: ['learn', 'practice', 'free'],
      default: null,
    },
    created_at: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true, collection: 'v2_topic_requests' },
);

export type V2TopicRequestDoc = InferSchemaType<typeof v2TopicRequestSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2TopicRequestModel(): Model<V2TopicRequestDoc> {
  return (
    (mongoose.models.V2TopicRequest as Model<V2TopicRequestDoc>) ||
    mongoose.model<V2TopicRequestDoc>('V2TopicRequest', v2TopicRequestSchema)
  );
}

/** Per-day prepare lock — second callers join the same prepare_day job. */
const v2PrepareLockSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    day: { type: Number, required: true, index: true },
    target_lang: { type: String, required: true },
    job_id: { type: String, required: true },
    /** TTL index field — lock expires so a stuck prepare can be retried. */
    expires_at: { type: Date, required: true, index: true },
  },
  { timestamps: true, collection: 'v2_prepare_locks' },
);

v2PrepareLockSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

export type V2PrepareLockDoc = InferSchemaType<typeof v2PrepareLockSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2PrepareLockModel(): Model<V2PrepareLockDoc> {
  return (
    (mongoose.models.V2PrepareLock as Model<V2PrepareLockDoc>) ||
    mongoose.model<V2PrepareLockDoc>('V2PrepareLock', v2PrepareLockSchema)
  );
}

const lessonStepSchema = new Schema(
  {
    id: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ['not_started', 'done', 'skipped'],
      default: 'not_started',
    },
    done_at: { type: Date, required: false },
  },
  { _id: false },
);

const lessonResumeSchema = new Schema(
  {
    step_id: { type: String, required: true },
    page_index: { type: Number, required: false },
    item_index: { type: Number, required: false },
    turn_index: { type: Number, required: false },
  },
  { _id: false },
);

const lessonPracticeSchema = new Schema(
  {
    times: { type: Number, required: true, default: 0 },
    last_at: { type: Date, required: false },
    said: { type: Number, required: true, default: 0 },
    understood: { type: Number, required: true, default: 0 },
    best_said: { type: Number, required: true, default: 0 },
  },
  { _id: false },
);

const v2LessonProgressSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    target_lang: { type: String, required: true, default: 'pt-PT' },
    day: { type: Number, required: true },
    status: {
      type: String,
      required: true,
      enum: ['locked', 'scheduled', 'available', 'in_progress', 'completed'],
      default: 'locked',
      index: true,
    },
    opens_on: { type: String, required: false },
    lesson_version: { type: Number, required: false },
    steps: { type: [lessonStepSchema], default: [] },
    resume: { type: lessonResumeSchema, required: false },
    story_test: { type: Schema.Types.Mixed, required: false },
    day_questions: {
      total: { type: Number, required: true, default: 0 },
      answered: { type: Number, required: true, default: 0 },
      first_try_correct: { type: Number, required: true, default: 0 },
      per_skill: { type: Schema.Types.Mixed, default: {} },
    },
    practice: {
      type: lessonPracticeSchema,
      required: true,
      default: () => ({
        times: 0,
        said: 0,
        understood: 0,
        best_said: 0,
      }),
    },
    started_at: { type: Date, required: false },
    completed_at: { type: Date, required: false },
    last_opened_at: { type: Date, required: false },
    times_completed: { type: Number, required: true, default: 0 },
    minutes: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, collection: 'v2_lesson_progress' },
);

v2LessonProgressSchema.index(
  { user_id: 1, target_lang: 1, day: 1 },
  { unique: true },
);
v2LessonProgressSchema.index({ user_id: 1, status: 1 });

export type V2LessonProgressDoc = InferSchemaType<
  typeof v2LessonProgressSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2LessonProgressModel(): Model<V2LessonProgressDoc> {
  return (
    (mongoose.models.V2LessonProgress as Model<V2LessonProgressDoc>) ||
    mongoose.model<V2LessonProgressDoc>(
      'V2LessonProgress',
      v2LessonProgressSchema,
    )
  );
}

const weakSpotEvidenceSchema = new Schema(
  {
    error_ids: { type: [String], default: [] },
    correct_ids: { type: [String], default: [] },
  },
  { _id: false },
);

const weakSpotExampleSchema = new Schema(
  {
    wrong: { type: String, required: true },
    right: { type: String, required: true },
  },
  { _id: false },
);

const v2WeakSpotSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    problem: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['open', 'improving', 'resolved'],
      default: 'open',
      index: true,
    },
    evidence: { type: weakSpotEvidenceSchema, required: true },
    examples: { type: [weakSpotExampleSchema], default: [] },
    items_seen: { type: [String], default: [] },
    opened_at: { type: Date, required: false },
    last_error_at: { type: Date, required: false },
    resolved_at: { type: Date, required: false },
    label_history: { type: Schema.Types.Mixed, default: [] },
    correct_history: { type: Schema.Types.Mixed, default: [] },
  },
  { timestamps: true, collection: 'v2_weak_spots' },
);

v2WeakSpotSchema.index({ user_id: 1, problem: 1 }, { unique: true });
v2WeakSpotSchema.index({ user_id: 1, status: 1, last_error_at: -1 });

export type V2WeakSpotDoc = InferSchemaType<typeof v2WeakSpotSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2WeakSpotModel(): Model<V2WeakSpotDoc> {
  return (
    (mongoose.models.V2WeakSpot as Model<V2WeakSpotDoc>) ||
    mongoose.model<V2WeakSpotDoc>('V2WeakSpot', v2WeakSpotSchema)
  );
}

const cardDeckCardSchema = new Schema(
  {
    item_id: { type: String, required: true },
    slot: {
      type: String,
      required: true,
      enum: ['recent', 'weak', 'older', 'window', 'maint'],
    },
    rating: {
      type: String,
      required: false,
      enum: ['again', 'hard', 'easy', 'know'],
    },
    hint: { type: Boolean, required: false },
    rated_at: { type: Date, required: false },
    round: { type: Number, required: false },
  },
  { _id: false },
);

const dailyReviewCardSchema = new Schema(
  {
    item_id: { type: String, required: true },
    kind: {
      type: String,
      required: true,
      enum: ['new', 'due', 'morning_miss'],
    },
  },
  { _id: false },
);

const dailyReviewSchema = new Schema(
  {
    morning: { type: [dailyReviewCardSchema], default: [] },
    evening: { type: [dailyReviewCardSchema], default: [] },
    leftover: { type: [dailyReviewCardSchema], default: [] },
    new_count: { type: Number, required: false, default: 0 },
    review_count: { type: Number, required: false, default: 0 },
    morning_status: {
      type: String,
      enum: ['pending', 'open', 'done'],
      default: 'pending',
    },
    evening_status: {
      type: String,
      enum: ['pending', 'open', 'done'],
      default: 'pending',
    },
    morning_ended_at: { type: String, required: false },
    morning_miss_ids: { type: [String], default: [] },
    soft_lock_ack: { type: Boolean, default: false },
    evening_notified: { type: Boolean, default: false },
  },
  { _id: false },
);

const v2CardDeckSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    local_date: { type: String, required: true, index: true },
    cards: { type: [cardDeckCardSchema], default: [] },
    status: {
      type: String,
      required: true,
      enum: ['open', 'done'],
      default: 'open',
    },
    built_at: { type: Date, required: true, default: () => new Date() },
    done_at: { type: Date, required: false },
    window: { type: Schema.Types.Mixed, required: false },
    budget_minutes: { type: Number, required: false },
    round: { type: Number, required: false, default: 1 },
    /** Two-session daily flashcard review (21-daily-review). */
    daily_review: { type: dailyReviewSchema, required: false },
  },
  { timestamps: true, collection: 'v2_card_decks' },
);

v2CardDeckSchema.index({ user_id: 1, local_date: 1 }, { unique: true });

export type V2CardDeckDoc = InferSchemaType<typeof v2CardDeckSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2CardDeckModel(): Model<V2CardDeckDoc> {
  return (
    (mongoose.models.V2CardDeck as Model<V2CardDeckDoc>) ||
    mongoose.model<V2CardDeckDoc>('V2CardDeck', v2CardDeckSchema)
  );
}

const coveragePairSchema = new Schema(
  {
    item_id: { type: String, required: true },
    skill: { type: String, required: true },
    form: { type: String, required: false },
    status: {
      type: String,
      required: true,
      enum: ['open', 'covered', 'carried_to_weak'],
      default: 'open',
    },
    /** Answer id that covered this pair (16 §5.1). */
    answer_id: { type: String, required: false },
  },
  { _id: false },
);

const v2CoveragePlanSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    lesson_day: { type: Number, required: true },
    /** Lesson version the plan was built from; a newer version rebuilds it. */
    lesson_version: { type: Number, required: false },
    pairs: { type: [coveragePairSchema], default: [] },
  },
  { timestamps: true, collection: 'v2_coverage_plans' },
);

v2CoveragePlanSchema.index({ user_id: 1, lesson_day: 1 }, { unique: true });

export type V2CoveragePlanDoc = InferSchemaType<typeof v2CoveragePlanSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2CoveragePlanModel(): Model<V2CoveragePlanDoc> {
  return (
    (mongoose.models.V2CoveragePlan as Model<V2CoveragePlanDoc>) ||
    mongoose.model<V2CoveragePlanDoc>('V2CoveragePlan', v2CoveragePlanSchema)
  );
}

const reviewStepSchema = new Schema(
  {
    kind: {
      type: String,
      required: true,
      enum: ['question', 'micro_check', 'find_image'],
    },
    lesson_day: { type: Number, required: true },
    pairs: { type: Schema.Types.Mixed, default: [] },
    slot_reason: {
      type: String,
      required: true,
      enum: [
        'last_chance',
        'weak',
        'grammar',
        'cumulative_grammar',
        'plan',
        'retest',
        'maint',
      ],
    },
    estimated_seconds: { type: Number, required: true },
    round: { type: Number, required: true },
    question_id: { type: String, required: false },
    question_version: { type: String, required: false },
    /** Frozen copy of what was shown (16 §7 / §9.1). */
    question: { type: Schema.Types.Mixed, required: false },
    /** First-try answer id once answered. */
    answer_id: { type: String, required: false },
    result: { type: Schema.Types.Mixed, required: false },
  },
  { _id: false },
);

const v2ReviewSessionSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    local_date: { type: String, required: true, index: true },
    /** day = مراجعة النهارده; week = مراجعة الأسبوع (23-weekly-home). */
    kind: {
      type: String,
      required: true,
      enum: ['day', 'week'],
      default: 'day',
      index: true,
    },
    /** Set when kind === 'week'. */
    week: { type: Number, required: false, default: null, index: true },
    /** Week progress counts snapshotted at build / end (23 §7.4). */
    week_counts_before: {
      type: Schema.Types.Mixed,
      required: false,
      default: null,
    },
    week_counts_after: {
      type: Schema.Types.Mixed,
      required: false,
      default: null,
    },
    window: { type: Schema.Types.Mixed, default: [] },
    budget_minutes: { type: Number, required: true },
    has_lesson_today: { type: Boolean, required: true, default: true },
    builder_version: { type: String, required: false, default: '1' },
    steps: { type: [reviewStepSchema], default: [] },
    rounds_total: { type: Number, required: true, default: 1 },
    rounds_done: { type: Number, required: true, default: 0 },
    resume: {
      round: { type: Number, required: false, default: 1 },
      step: { type: Number, required: false, default: 0 },
    },
    status: {
      type: String,
      required: true,
      enum: ['open', 'done'],
      default: 'open',
    },
    built_at: { type: Date, required: false },
    done_at: { type: Date, required: false },
  },
  { timestamps: true, collection: 'v2_review_sessions' },
);

/** Daily coach review: one per user × local date. */
v2ReviewSessionSchema.index(
  { user_id: 1, kind: 1, local_date: 1 },
  {
    unique: true,
    partialFilterExpression: { kind: 'day' },
  },
);
/** Weekly review attempts: one per user × week × local date. */
v2ReviewSessionSchema.index(
  { user_id: 1, kind: 1, week: 1, local_date: 1 },
  {
    unique: true,
    partialFilterExpression: { kind: 'week', week: { $type: 'number' } },
  },
);
v2ReviewSessionSchema.index({ user_id: 1, kind: 1, week: 1, status: 1 });

export type V2ReviewSessionDoc = InferSchemaType<
  typeof v2ReviewSessionSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ReviewSessionModel(): Model<V2ReviewSessionDoc> {
  return (
    (mongoose.models.V2ReviewSession as Model<V2ReviewSessionDoc>) ||
    mongoose.model<V2ReviewSessionDoc>(
      'V2ReviewSession',
      v2ReviewSessionSchema,
    )
  );
}

/** Per-user level view rebuilt from the answer log (16 §9.3). User-keyed — A5. */
const v2UserLevelSchema = new Schema(
  {
    user_id: { type: String, required: true, unique: true, index: true },
    rebuilt_at: { type: Date, required: true },
    skills: { type: Schema.Types.Mixed, required: true, default: {} },
    patterns: { type: Schema.Types.Mixed, required: true, default: {} },
    lessons: { type: Schema.Types.Mixed, required: true, default: {} },
    /** Weak-spot problem ids only — no copy of v2_weak_spots. */
    problem_ids: { type: [String], default: [] },
    /** Median time_ms per question type (user, after ≥30 of that type). */
    time_by_type: { type: Schema.Types.Mixed, required: false, default: {} },
    answer_count: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, collection: 'v2_user_level' },
);

export type V2UserLevelDoc = InferSchemaType<typeof v2UserLevelSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2UserLevelModel(): Model<V2UserLevelDoc> {
  return (
    (mongoose.models.V2UserLevel as Model<V2UserLevelDoc>) ||
    mongoose.model<V2UserLevelDoc>('V2UserLevel', v2UserLevelSchema)
  );
}

/**
 * Aggregated per-question stats across learners (16 §9.3).
 * Not user-keyed — survives account deletion.
 */
const v2PracticeQuestionStatsSchema = new Schema(
  {
    question_id: { type: String, required: true, unique: true, index: true },
    attempts: { type: Number, required: true, default: 0 },
    first_try_total: { type: Number, required: true, default: 0 },
    first_try_correct: { type: Number, required: true, default: 0 },
    avg_time_ms: { type: Number, required: true, default: 0 },
    /** Mean scorer score over first tries that have a score (22 §6). */
    avg_score: { type: Number, required: false, default: null },
    /** Histogram of wrong/near_miss answer keys → count. */
    wrong_answers: { type: Schema.Types.Mixed, required: false, default: {} },
    /** Histogram of scorer error types → count. */
    error_types: { type: Schema.Types.Mixed, required: false, default: {} },
    auto_flagged_at: { type: Date, required: false, default: null },
    rebuilt_at: { type: Date, required: true },
  },
  { timestamps: true, collection: 'v2_practice_question_stats' },
);

export type V2PracticeQuestionStatsDoc = InferSchemaType<
  typeof v2PracticeQuestionStatsSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2PracticeQuestionStatsModel(): Model<V2PracticeQuestionStatsDoc> {
  return (
    (mongoose.models.V2PracticeQuestionStats as Model<V2PracticeQuestionStatsDoc>) ||
    mongoose.model<V2PracticeQuestionStatsDoc>(
      'V2PracticeQuestionStats',
      v2PracticeQuestionStatsSchema,
    )
  );
}

const v2ActivityDaySchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    local_date: { type: String, required: true, index: true },
    minutes: { type: Number, required: true, default: 0 },
    lesson_steps_done: { type: Number, required: true, default: 0 },
    cards_rated: { type: Number, required: true, default: 0 },
    conversation_turns: { type: Number, required: true, default: 0 },
    questions_answered: { type: Number, required: true, default: 0 },
    counts_for_streak: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, collection: 'v2_activity_days' },
);

v2ActivityDaySchema.index({ user_id: 1, local_date: 1 }, { unique: true });

export type V2ActivityDayDoc = InferSchemaType<typeof v2ActivityDaySchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ActivityDayModel(): Model<V2ActivityDayDoc> {
  return (
    (mongoose.models.V2ActivityDay as Model<V2ActivityDayDoc>) ||
    mongoose.model<V2ActivityDayDoc>('V2ActivityDay', v2ActivityDaySchema)
  );
}

const v2ProblemRequestSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    wrong: { type: String, required: true },
    right: { type: String, required: true },
    note_tl: { type: String, required: false },
    question_type: { type: String, required: false },
    day: { type: Number, required: false },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { timestamps: true, collection: 'v2_problem_requests' },
);

v2ProblemRequestSchema.index({ user_id: 1, at: -1 });

export type V2ProblemRequestDoc = InferSchemaType<
  typeof v2ProblemRequestSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ProblemRequestModel(): Model<V2ProblemRequestDoc> {
  return (
    (mongoose.models.V2ProblemRequest as Model<V2ProblemRequestDoc>) ||
    mongoose.model<V2ProblemRequestDoc>(
      'V2ProblemRequest',
      v2ProblemRequestSchema,
    )
  );
}

const v2ProgressEventIdempotencySchema = new Schema(
  {
    event_id: { type: String, required: true },
    user_id: { type: String, required: true, index: true },
    kind: { type: String, required: true },
    result: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true, collection: 'v2_progress_event_idempotency' },
);

v2ProgressEventIdempotencySchema.index(
  { event_id: 1, user_id: 1 },
  { unique: true },
);

export type V2ProgressEventIdempotencyDoc = InferSchemaType<
  typeof v2ProgressEventIdempotencySchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ProgressEventIdempotencyModel(): Model<V2ProgressEventIdempotencyDoc> {
  return (
    (mongoose.models.V2ProgressEventIdempotency as Model<V2ProgressEventIdempotencyDoc>) ||
    mongoose.model<V2ProgressEventIdempotencyDoc>(
      'V2ProgressEventIdempotency',
      v2ProgressEventIdempotencySchema,
    )
  );
}

const v2CustomItemSchema = new Schema(
  {
    id: { type: String, required: true },
    target_lang: { type: String, required: true, index: true },
    lemma: { type: String, required: true },
    pos: {
      type: String,
      required: true,
      enum: ['noun', 'verb', 'adjective', 'phrase'],
    },
    tl: { type: String, required: true },
    tl_f: { type: String, required: false },
    gender: {
      type: String,
      required: false,
      enum: ['m', 'f', 'n'],
    },
    ar: { type: String, required: true },
    /** Learner meanings by UI language key (21 vocab levels). */
    meaning: { type: Schema.Types.Mixed, required: false },
    eg_note: { type: String, required: false },
    example_tl: { type: String, required: true },
    example_ar: { type: String, required: true },
    say: { type: String, required: false },
    /** Stable English concept id (21 §8). */
    concept: { type: String, required: false, index: true },
    /** English slug for global image key word.<concept_en> (12 §2.10). */
    concept_en: { type: String, required: false, index: true },
    transfer: {
      type: String,
      required: false,
      enum: ['yes', 'adapt', 'no'],
    },
    pivot: {
      type: {
        lang: { type: String, required: false },
        word: { type: String, required: false },
        sentence: { type: String, required: false },
      },
      required: false,
    },
    en_status: {
      type: String,
      required: false,
      enum: ['draft', 'approved'],
      index: true,
    },
    image: { type: Schema.Types.Mixed, required: false },
    status: {
      type: String,
      required: true,
      enum: ['custom', 'official'],
      default: 'custom',
    },
    /** How this pool item was created/promoted (20 work deck, 21 vocab levels, etc.). */
    source: { type: String, required: false, index: true },
    priority: {
      type: String,
      required: false,
      enum: ['essential', 'useful', 'situational'],
    },
    target: {
      type: String,
      required: false,
      enum: ['produce', 'understand'],
    },
    survival: { type: Boolean, required: false, default: false },
    reviewed: { type: Boolean, required: false, default: false },
    deck_ids: { type: [String], default: [] },
  },
  { timestamps: true, collection: 'v2_custom_items' },
);

v2CustomItemSchema.index(
  { target_lang: 1, lemma: 1, pos: 1 },
  { unique: true },
);
v2CustomItemSchema.index({ id: 1 }, { unique: true });

export type V2CustomItemDoc = InferSchemaType<typeof v2CustomItemSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2CustomItemModel(): Model<V2CustomItemDoc> {
  return (
    (mongoose.models.V2CustomItem as Model<V2CustomItemDoc>) ||
    mongoose.model<V2CustomItemDoc>('V2CustomItem', v2CustomItemSchema)
  );
}

const v2CustomDeckSchema = new Schema(
  {
    target_lang: { type: String, required: true, index: true },
    title_tl: { type: String, required: true },
    title_ar: { type: String, required: true },
    tags: { type: [String], default: [] },
    item_ids: { type: [String], default: [] },
    topic: { type: String, required: false },
    created_by: { type: String, required: false, default: null, index: true },
    visibility: {
      type: String,
      required: true,
      enum: ['public', 'hidden'],
      default: 'public',
    },
    report_count: { type: Number, required: true, default: 0 },
    added_count: { type: Number, required: true, default: 0 },
    images_status: {
      type: String,
      required: true,
      enum: ['none', 'queued', 'partial', 'ready'],
      default: 'none',
    },
    status: {
      type: String,
      required: true,
      enum: ['custom', 'promoted'],
      default: 'custom',
    },
    promoted_to: { type: String, required: false },
    generation_cost: { type: Schema.Types.Mixed, required: false },
  },
  { timestamps: true, collection: 'v2_custom_decks' },
);

v2CustomDeckSchema.index({ added_count: -1 });
v2CustomDeckSchema.index({ visibility: 1, status: 1, added_count: -1 });
v2CustomDeckSchema.index(
  { title_tl: 'text', title_ar: 'text', tags: 'text' },
  { name: 'custom_deck_text' },
);

export type V2CustomDeckDoc = InferSchemaType<typeof v2CustomDeckSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2CustomDeckModel(): Model<V2CustomDeckDoc> {
  return (
    (mongoose.models.V2CustomDeck as Model<V2CustomDeckDoc>) ||
    mongoose.model<V2CustomDeckDoc>('V2CustomDeck', v2CustomDeckSchema)
  );
}

const v2UserDeckSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    deck_id: { type: String, required: true },
    deck_kind: {
      type: String,
      required: true,
      enum: ['custom', 'official', 'situation'],
      default: 'custom',
    },
    added_at: { type: Date, required: true, default: () => new Date() },
    /** local_date → count of new cards introduced that day for this deck */
    new_cards_by_day: { type: Schema.Types.Mixed, default: {} },
    /** local_date → ratings in a deck session (for streak ≥10). */
    ratings_by_day: { type: Schema.Types.Mixed, default: {} },
    /** 21 §6.0: none | browsing | studying | paused */
    state: {
      type: String,
      required: false,
      enum: ['none', 'browsing', 'studying', 'paused'],
      default: 'none',
    },
    started_at: { type: Date, required: false, default: null },
    paused_at: { type: Date, required: false, default: null },
    /** Recent opens for «كمّل من حيث وقفت» (deck id + mode). */
    last_opened_at: { type: Date, required: false, default: null },
    last_mode: {
      type: String,
      required: false,
      enum: ['study', 'browse'],
      default: null,
    },
    /** Cards picked via «ضيفه للمذاكرة» while browsing (21 §6.4). */
    picked_item_ids: { type: [String], default: [] },
  },
  { timestamps: true, collection: 'v2_user_decks' },
);

v2UserDeckSchema.index({ user_id: 1, deck_id: 1 }, { unique: true });

export type V2UserDeckDoc = InferSchemaType<typeof v2UserDeckSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2UserDeckModel(): Model<V2UserDeckDoc> {
  return (
    (mongoose.models.V2UserDeck as Model<V2UserDeckDoc>) ||
    mongoose.model<V2UserDeckDoc>('V2UserDeck', v2UserDeckSchema)
  );
}

const v2DeckReportSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    deck_id: { type: String, required: true },
    reason: {
      type: String,
      required: true,
      enum: [
        'wrong_word',
        'brazilian',
        'offensive',
        'other',
        'wrong_picture',
      ],
    },
    /** Optional custom item id when reason is wrong_picture. */
    item_id: { type: String, required: false, default: '' },
  },
  { timestamps: true, collection: 'v2_deck_reports' },
);

v2DeckReportSchema.index(
  { user_id: 1, deck_id: 1, item_id: 1 },
  { unique: true },
);
v2DeckReportSchema.index({ deck_id: 1 });
v2DeckReportSchema.index({ item_id: 1, reason: 1 });

export type V2DeckReportDoc = InferSchemaType<typeof v2DeckReportSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2DeckReportModel(): Model<V2DeckReportDoc> {
  return (
    (mongoose.models.V2DeckReport as Model<V2DeckReportDoc>) ||
    mongoose.model<V2DeckReportDoc>('V2DeckReport', v2DeckReportSchema)
  );
}

const v2CustomDeckJobSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    local_date: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['queued', 'running', 'done', 'failed'],
      default: 'queued',
    },
    attempts: { type: Number, required: true, default: 0 },
    topic: { type: String, required: false },
    /** Preview payload for save (draft). */
    preview: { type: Schema.Types.Mixed, required: false },
    cost: { type: Schema.Types.Mixed, required: false },
    latency_ms: { type: Number, required: false },
    error: { type: String, required: false },
    counts_for_quota: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, collection: 'v2_custom_deck_jobs' },
);

v2CustomDeckJobSchema.index({ user_id: 1, local_date: 1, counts_for_quota: 1 });
v2CustomDeckJobSchema.index({ local_date: 1, counts_for_quota: 1 });

export type V2CustomDeckJobDoc = InferSchemaType<
  typeof v2CustomDeckJobSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2CustomDeckJobModel(): Model<V2CustomDeckJobDoc> {
  return (
    (mongoose.models.V2CustomDeckJob as Model<V2CustomDeckJobDoc>) ||
    mongoose.model<V2CustomDeckJobDoc>(
      'V2CustomDeckJob',
      v2CustomDeckJobSchema,
    )
  );
}

/** Durable pending flashcard ratings applied after the HTTP response. */
const v2CardReviewJobSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    local_date: { type: String, required: true, index: true },
    item_id: { type: String, required: true },
    rating: {
      type: String,
      required: true,
      enum: ['again', 'hard', 'easy', 'know'],
    },
    tz: { type: String, required: false },
    status: {
      type: String,
      required: true,
      enum: ['queued', 'running', 'done', 'failed'],
      default: 'queued',
      index: true,
    },
    error: { type: String, required: false },
    processed_at: { type: Date, required: false },
  },
  { timestamps: true, collection: 'v2_card_review_jobs' },
);

v2CardReviewJobSchema.index(
  { user_id: 1, local_date: 1, item_id: 1 },
  { unique: true },
);
v2CardReviewJobSchema.index({ status: 1, createdAt: 1 });

export type V2CardReviewJobDoc = InferSchemaType<
  typeof v2CardReviewJobSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2CardReviewJobModel(): Model<V2CardReviewJobDoc> {
  return (
    (mongoose.models.V2CardReviewJob as Model<V2CardReviewJobDoc>) ||
    mongoose.model<V2CardReviewJobDoc>(
      'V2CardReviewJob',
      v2CardReviewJobSchema,
    )
  );
}

const v2OfficialDeckSchema = new Schema(
  {
    target_lang: { type: String, required: true, index: true },
    title_tl: { type: String, required: true },
    title_ar: { type: String, required: true },
    tags: { type: [String], default: [] },
    item_ids: { type: [String], default: [] },
    /** Ordered list with per-item group (20). Kept in sync with item_ids. */
    items: {
      type: [
        {
          item_id: { type: String, required: true },
          group: { type: String, required: true },
          /** Vocab-levels group order within the deck (21). */
          group_order: { type: Number, required: false },
          /** JSON concept slug for sentence.<concept_en>.n image keys. */
          concept_en: { type: String, required: false },
          /** JSON lemma / headword (card + concept fallback). Keep brackets for admin (21). */
          tl: { type: String, required: false },
          pos: { type: String, required: false },
          /** Deck-authored example (kept even when item_id is a core match). */
          example_tl: { type: String, required: false },
          example_ar: { type: String, required: false },
          /** Meanings by UI language key (21). */
          meaning: { type: Schema.Types.Mixed, required: false },
          /** Work-deck / vocab-levels sentence cards — on the deck list only. */
          sentences: { type: Schema.Types.Mixed, required: false },
          conj: { type: Schema.Types.Mixed, required: false },
          /** Source file item id (e.g. pt.apanhar). */
          file_id: { type: String, required: false },
        },
      ],
      default: [],
    },
    groups: {
      type: [
        {
          id: { type: String, required: true },
          title_ar: { type: String, required: true },
          /** Full title map by UI language (21). */
          title: { type: Schema.Types.Mixed, required: false },
          order: { type: Number, required: false },
          slug: { type: String, required: false },
        },
      ],
      default: [],
    },
    /** Optional learner tab id (e.g. work, levels). Decks with a tab never appear in مواضيع. */
    tab: { type: String, required: false, default: null, index: true },
    /** Stable file-import key (e.g. everyday-actions, a1.g01.d1). Unique with target_lang when set. */
    key: { type: String, required: false, index: true },
    /** Vocab-levels CEFR band (21 rev. 2). */
    level: { type: String, required: false, default: null, index: true },
    /** Vocab-levels topic id (e.g. a1.g01); topic is grouping, not a deck. */
    topic_id: { type: String, required: false, default: null, index: true },
    topic_order: { type: Number, required: false, default: null },
    deck_order: { type: Number, required: false, default: null },
    /** Topic title map by UI language (21). */
    topic_title: { type: Schema.Types.Mixed, required: false },
    /** Deck title map by UI language (21). */
    title: { type: Schema.Types.Mixed, required: false },
    /** Intensive SRS ladder (20 §2.3b). */
    ladder: {
      type: String,
      required: false,
      enum: ['intensive'],
      default: null,
    },
    intensive_until: { type: Date, required: false, default: null },
    /** Vocab-levels tense/person label maps (21). */
    codes: { type: Schema.Types.Mixed, required: false },
    /** Vocab-levels image style + palettes (21). */
    image: { type: Schema.Types.Mixed, required: false },
    /** Last import report (matches, near matches, conjugation flags). */
    import_report: { type: Schema.Types.Mixed, required: false },
    status: {
      type: String,
      required: true,
      enum: ['draft', 'published'],
      default: 'draft',
    },
    source_deck: { type: String, required: false },
    /** How this official deck was created. */
    source: {
      type: String,
      required: false,
      enum: ['promoted', 'admin_topic', 'micro', 'work_deck', 'vocab_levels'],
      index: true,
    },
    micro_series_id: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_official_decks' },
);

v2OfficialDeckSchema.index({ status: 1, target_lang: 1 });
v2OfficialDeckSchema.index(
  { target_lang: 1, key: 1 },
  {
    unique: true,
    partialFilterExpression: { key: { $type: 'string' } },
  },
);

export type V2OfficialDeckDoc = InferSchemaType<typeof v2OfficialDeckSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2OfficialDeckModel(): Model<V2OfficialDeckDoc> {
  return (
    (mongoose.models.V2OfficialDeck as Model<V2OfficialDeckDoc>) ||
    mongoose.model<V2OfficialDeckDoc>('V2OfficialDeck', v2OfficialDeckSchema)
  );
}

/** Standalone situation flashcard banks (items-only; not a full lesson). */
const v2SituationCardBankSchema = new Schema(
  {
    day: { type: Number, required: true, index: true },
    target_lang: { type: String, required: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ['generating', 'ready', 'failed'],
      default: 'generating',
      index: true,
    },
    items: { type: Schema.Types.Mixed, required: true, default: [] },
    error: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_situation_card_banks' },
);

v2SituationCardBankSchema.index({ day: 1, target_lang: 1 }, { unique: true });

export type V2SituationCardBankDoc = InferSchemaType<
  typeof v2SituationCardBankSchema
> & {
  _id: mongoose.Types.ObjectId;
};

export function V2SituationCardBankModel(): Model<V2SituationCardBankDoc> {
  return (
    (mongoose.models.V2SituationCardBank as Model<V2SituationCardBankDoc>) ||
    mongoose.model<V2SituationCardBankDoc>(
      'V2SituationCardBank',
      v2SituationCardBankSchema,
    )
  );
}

/** Frequency list rows (17 §10). Code-only; LLM never writes. */
const v2FrequencyWordSchema = new Schema(
  {
    lang: { type: String, required: true, index: true },
    word: { type: String, required: true },
    rank: { type: Number, required: true, min: 1 },
    pos: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_frequency_words' },
);

v2FrequencyWordSchema.index({ lang: 1, word: 1 }, { unique: true });
v2FrequencyWordSchema.index({ lang: 1, rank: 1 });

export type V2FrequencyWordDoc = InferSchemaType<typeof v2FrequencyWordSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2FrequencyWordModel(): Model<V2FrequencyWordDoc> {
  return (
    (mongoose.models.V2FrequencyWord as Model<V2FrequencyWordDoc>) ||
    mongoose.model<V2FrequencyWordDoc>('V2FrequencyWord', v2FrequencyWordSchema)
  );
}

/** Computed core-item weights (17 §3–§4). Code-only; never on the answer path. */
const v2ItemWeightSchema = new Schema(
  {
    item_id: { type: String, required: true, index: true },
    lang: { type: String, required: true, index: true },
    day: { type: Number, required: true },
    tl: { type: String, required: true },
    kind: { type: String, required: true },
    priority: { type: String, required: true },
    survival: { type: Boolean, required: true, default: false },
    freq_rank: { type: Number, required: false, default: null },
    reuse_count: { type: Number, required: true, default: 0 },
    weight: { type: Number, required: true, min: 0, max: 100 },
    weight_why: { type: [String], required: true, default: [] },
    needs_review: { type: Boolean, required: true, default: true },
    updated_at: { type: Date, required: true },
  },
  { timestamps: true, collection: 'v2_item_weights' },
);

v2ItemWeightSchema.index({ item_id: 1, lang: 1 }, { unique: true });
v2ItemWeightSchema.index({ lang: 1, weight: -1 });
v2ItemWeightSchema.index({ lang: 1, needs_review: 1 });

export type V2ItemWeightDoc = InferSchemaType<typeof v2ItemWeightSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2ItemWeightModel(): Model<V2ItemWeightDoc> {
  return (
    (mongoose.models.V2ItemWeight as Model<V2ItemWeightDoc>) ||
    mongoose.model<V2ItemWeightDoc>('V2ItemWeight', v2ItemWeightSchema)
  );
}

/* Library models live in ./libraryModels (Turbopack HMR-safe split). */
export type {
  V2LibraryBriefDoc,
  V2LibraryEpisodeDoc,
  V2LibraryJobDoc,
  V2LibraryVoiceDoc,
  V2LibrarySettingsDoc,
  V2LibraryVoiceTestDoc,
  V2LibraryMomentDoc,
  V2LibraryTtsUsageDoc,
  V2LibraryProgressDoc,
} from './libraryModels';
export {
  V2LibraryBriefModel,
  V2LibraryEpisodeModel,
  V2LibraryJobModel,
  V2LibraryVoiceModel,
  V2LibrarySettingsModel,
  V2LibraryVoiceTestModel,
  V2LibraryMomentModel,
  V2LibraryTtsUsageModel,
  V2LibraryProgressModel,
} from './libraryModels';

/* Micro clips models live in ./microModels (19-micro-clips.md). */
export type {
  V2MicroSeriesDoc,
  V2MicroClipDoc,
  V2MicroProgressDoc,
  V2MicroDailyDoc,
} from './microModels';
export {
  V2MicroSeriesModel,
  V2MicroClipModel,
  V2MicroProgressModel,
  V2MicroDailyModel,
} from './microModels';

void overrideFormSchema;
void skillSrsSchema;
void errorProblemLabelSchema;
