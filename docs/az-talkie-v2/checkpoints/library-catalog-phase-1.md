# Checkpoint · Phase 1 (voices from env)

## Files
- `.env.library.example`
- `content/v2/library/voices.json` (env_key, duarte/teresa, no stored ids)
- `lib/v2/library/voiceResolve.ts`
- `lib/v2/library/voiceAdmin.ts`, `importFromContent.ts`, `types.ts`
- `app/(v2)/v2-admin/library/voices/page.tsx`
- `tests/v2-library-voices-env.test.ts`

## Works
- Resolve cast key → env status set/missing without throwing
- Pool uniqueness; learner_f for female profile
- Admin voices table shows env key + status (no id editing)

## Skipped
- Approve + test play still later
