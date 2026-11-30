# Checkpoint · Library catalog final

Epic: voice registry → 26 briefs → learner home/progress → gen gap-fill through audio.

## Commits (local, not pushed)

| Phase | Commit | Message |
|-------|--------|---------|
| 1 | `5ce806b` | feat(library): resolve voices from LIBRARY_VOICE_* env |
| 2 | `952de29` | feat(library): seed 26 briefs with format/layout and import |
| 3 | `1c7e4ee` | feat(library): learner home, progress, stage routing |
| 4 | `6c6276b` | feat(library): format beats, 14e script checks, voice-gated audio |

## Files per phase

### Phase 1 · Voices from env
- `.env.library.example` (force-added)
- `content/v2/library/voices.json` — `env_key`, duarte/teresa, no stored ids
- `lib/v2/library/voiceResolve.ts`
- `app/(v2)/v2-admin/library/voices/page.tsx` + `voiceAdmin` read path
- `tests/v2-library-voices-env.test.ts`
- Checkpoint: `library-catalog-phase-1.md`

### Phase 2 · Catalog 26
- Briefs 01–26 under `content/v2/library/briefs/` (format/layout; 17/19 chat; 14/18 phone_call)
- `mergeImport` / `importFromContent` / admin list columns + voice status
- `tests/v2-library-catalog.test.ts`

### Phase 3 · Learner home + progress
- `components/v2/library/LibraryHome.tsx`, `lib/v2/library/homeFilters.ts`
- `lib/v2/library/progress.ts`, `app/api/v2/library/progress/route.ts`
- `app/(v2)/(tabs)/library/page.tsx`, `[slug]/page.tsx`
- Stage shell reports finish → progress
- `tests/v2-library-home.test.ts`
- Checkpoint: `library-catalog-phase3.md`

### Phase 4 · Gen gaps
- `lib/v2/library/formatBeats.ts`, `deliveryAudio.ts`
- Brief editor format → beat template; script prompt v2; §4.4 warnings
- Audio gated on missing `LIBRARY_VOICE_*` / `ELEVENLABS_API_KEY`
- Publish checklist `voices_env`
- `tests/v2-library-phase4-gaps.test.ts`
- Checkpoints: `library-catalog-phase4-inventory.md`, `library-catalog-phase4.md`

## Live vs fixture

| Surface | Source |
|---------|--------|
| `/library` home | Published Mongo episodes + progress |
| Dev fixture | `senhorio-chamada-fixture` when `isV2DevAllowed` — opens stage player |
| Stage player | `layout === 'stage'` + timings ready → `StageEpisodeShell` |
| Other formats | قريبًا (`LibraryComingSoon`) |
| Admin pipeline | Existing `/v2-admin/library` LA flow |

## Blocked on env

Until Omar fills voice ids and ElevenLabs:

- `/v2-admin/library/voices` shows **missing** for every key
- Audio build for 09 (`senhorio-chamada`) refuses with `missing voices: carlos, yassin` (and/or missing `ELEVENLABS_API_KEY`)
- Publish checklist item `voices_env` fails

## Omar steps

1. Copy `.env.library.example` keys into `.env.local` and fill `LIBRARY_VOICE_*` (at least `LIBRARY_VOICE_CARLOS`, `LIBRARY_VOICE_YASSIN`) plus `ELEVENLABS_API_KEY` / `LIBRARY_TTS_*` as needed.
2. Restart the Next dev server.
3. Open `/v2-admin/library/voices` — those keys should show **set**.
4. Import catalog if needed → open brief **09** → approve brief → generate script → tokens → review.
5. Build audio for 09 (unblocks once env is set).
6. Publish when checklist is green; open `/library` on phone (fixture works in dev without publish).
