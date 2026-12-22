/**
 * Learner screen → API routes (MB1 audit).
 * Mobile may only call these `/api/v2/*` paths (plus Better Auth).
 */
export type LearnerScreenRouteRow = {
  screen: string;
  section3: number;
  routes: string[];
  status: 'ready' | 'partial' | 'gap';
  notes?: string;
};

export const LEARNER_SCREEN_ROUTES: readonly LearnerScreenRouteRow[] = [
  {
    screen: 'Sign-in / onboarding / settings / delete',
    section3: 1,
    routes: [
      '/api/auth/*',
      'GET /api/v2/auth/providers',
      'GET|PATCH /api/v2/me',
      'POST /api/v2/me/delete',
      'POST /api/v2/reports',
    ],
    status: 'partial',
    notes: 'Expo plugin + header session still B1; ui_locale / active_course B7/B10',
  },
  {
    screen: 'Home (weekly + daily sessions)',
    section3: 2,
    routes: ['GET /api/v2/me/summary', 'GET /api/v2/path'],
    status: 'ready',
    notes: 'B12 done; cheap not-changed optional',
  },
  {
    screen: 'Lesson player (chat + pages)',
    section3: 3,
    routes: [
      'GET /api/v2/lessons/[day]/play',
      'GET /api/v2/lessons/[day]',
      'POST /api/v2/answers',
      'POST /api/v2/progress/events',
    ],
    status: 'ready',
    notes: 'Play route includes chat_script + resume + turns (B13/MB6)',
  },
  {
    screen: 'Flashcards module',
    section3: 4,
    routes: [
      'GET /api/v2/cards/home',
      'GET /api/v2/cards/today',
      'GET /api/v2/cards/[itemId]',
      'GET /api/v2/decks/[id]',
      'GET /api/v2/decks/[id]/session',
      'GET /api/v2/work-deck',
      'GET /api/v2/levels-deck',
      'GET /api/v2/levels/week-session',
      'GET /api/v2/custom-decks/*',
      'POST /api/v2/answers',
    ],
    status: 'ready',
  },
  {
    screen: 'Review sessions (morning/evening/work/week)',
    section3: 5,
    routes: [
      'GET /api/v2/daily-review',
      'GET /api/v2/review/today',
      'GET /api/v2/review/week',
      'GET /api/v2/levels/week-session',
      'POST /api/v2/answers',
    ],
    status: 'ready',
  },
  {
    screen: 'Practice engine + mic',
    section3: 6,
    routes: [
      'GET /api/v2/review/today',
      'POST /api/v2/answers',
      'POST /api/v2/stt',
    ],
    status: 'ready',
    notes: 'MB9 — Review tab uses review/today; Talk ممارسة uses convo-review. PWA may still use /api/stt',
  },
  {
    screen: 'Role-play call',
    section3: 7,
    routes: [
      'GET /api/v2/roleplay/catalog',
      'POST /api/v2/convo/start',
      'POST /api/v2/convo/turn',
      'POST /api/v2/convo/end',
      'POST /api/v2/stt',
    ],
    status: 'ready',
  },
  {
    screen: 'Conversations (custom + free)',
    section3: 8,
    routes: [
      'GET /api/v2/chat/lesson-topics',
      'POST /api/v2/chat/start',
      'POST /api/v2/chat/turn',
      'POST /api/v2/chat/translate',
      'POST /api/v2/chat/hint',
      'POST /api/v2/chat/correct',
      'POST /api/v2/session/start',
      'GET /api/v2/session/state',
      'POST /api/v2/session/turn',
      'POST /api/v2/convo/start',
      'POST /api/v2/convo/turn',
      'GET /api/v2/convo/topics',
    ],
    status: 'ready',
    notes: 'Mobile Talk matches web /talk/chat and /talk/custom',
  },
  {
    screen: 'Library',
    section3: 9,
    routes: [
      'GET /api/v2/library/home',
      'GET /api/v2/library/episodes',
      'GET /api/v2/library/episodes/[slug]',
      'POST /api/v2/library/progress',
    ],
    status: 'ready',
  },
  {
    screen: 'Micro clips',
    section3: 10,
    routes: [
      'GET /api/v2/micro/daily',
      'GET /api/v2/micro/series',
      'GET /api/v2/micro/series/[slug]',
      'POST /api/v2/micro/series/[slug]/ensure',
      'GET /api/v2/micro/series/[slug]/ensure',
      'POST /api/v2/micro/clips/[id]/progress',
    ],
    status: 'ready',
  },
  {
    screen: 'Review conversation',
    section3: 11,
    routes: [
      'POST /api/v2/convo-review/start',
      'POST /api/v2/convo-review/turn',
      'GET /api/v2/convo-review/pack-status',
    ],
    status: 'ready',
  },
  {
    screen: 'Paywall + subscription',
    section3: 12,
    routes: [
      'GET /api/v2/entitlements',
      'POST /api/v2/webhooks/revenuecat',
    ],
    status: 'ready',
    notes:
      'MB12 — v2_entitlements; RevenueCat webhook; manual/web grants via POST /api/v2/admin/entitlements/[userId]',
  },
] as const;
