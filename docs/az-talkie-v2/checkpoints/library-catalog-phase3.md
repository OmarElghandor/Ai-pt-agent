# Checkpoint · Library catalog Phase 3

**Commit message:** `feat(library): learner home, progress, stage routing`

## Shipped
- Learner L-home2: `components/v2/library/LibraryHome.tsx` + `lib/v2/library/homeFilters.ts`
- Home page loads published episodes + progress; fixture when `isV2DevAllowed`
- Progress API `GET/POST /api/v2/library/progress` → `v2_library_progress`
- Stage shell reports finished progress on end
- `[slug]` routes stage layout with timings → `StageEpisodeShell`; else قريبًا; unpublished 404
- Tests: `tests/v2-library-home.test.ts`

## Done when
- Phone home matches design chips/search/continue
- Fixture opens stage player
- Progress survives reload (API + Mongo)
