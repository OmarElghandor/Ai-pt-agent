# Checkpoint · Phase 0 (stage player ingest)

Date: 2026-11-30

## 14d status

| Area | Status |
|---|---|
| Mongo `v2_library_*` collections / models | Built |
| Brief → Script → Tokens → Review → Voices → Audio → Publish | Built |
| Images stage | Partly (manifest `scene`\|`cover` + stub generate; no real Cloudinary job) |
| Voice registry | Built |
| Learner library UI / player / word sheet | Missing (day-list stub only) |
| Audio clock / stage player | Missing (started next phase) |
| `format`, `hook_line`, `layout`, cast `accent`, token `key`, portrait kind | Types started in Phase 0; admin/model wiring in LS5 |

## Done this phase

- Docs: `14e-library-formats.md`, `14f-library-stage-player.md` in `docs/az-talkie-v2/`
- Path fix: `docs/langify-v2` → `docs/az-talkie-v2` in 14f §9
- Design refs already under `design/reference/library/stage/` (README stage section present)
- Types: formats, `layoutFromFormat`, line/token/cast/episode view shapes
- Theme: stage cast/blob CSS vars in `app/(v2)/v2.css`
- Fixture: `lib/v2/library/fixtures/senhorioChamada.ts`

## Skipped

- No app player UI yet (Phase 1+)
- Did not change Mongo schema yet (Phase 5)
