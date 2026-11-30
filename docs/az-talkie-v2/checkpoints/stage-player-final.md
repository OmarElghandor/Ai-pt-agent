# Checkpoint · Final (learner routes)

## Files per phase

| Phase | Commit | Highlights |
|---|---|---|
| 0 | `chore(library): ingest stage refs…` | docs 14e/14f, stage refs, types, fixture, theme tokens |
| 1 | `feat(library): LS1 shared audio clock…` | resolveClockState, useLibraryAudioClock, `/v2-dev/stage-clock` |
| 2 | `feat(library): LS2 stage layout…` | blobs, bar, highlight, `/v2-dev/stage-player` |
| 3 | `feat(library): LS3 stage caption…` | caption, waveform, transcript + word sheets |
| 4 | `feat(library): LS4 stage hook…` | hook → play → end shell |
| 5 | `feat(library): LS5 hook_line…` | admin hook/star, portrait manifest |
| Final | this | `/library` list + `/library/[slug]` stage/placeholder |

## Real vs fixture
- **Fixture (dev):** `senhorio-chamada-fixture` — full stage player with timer clock, no audio file.
- **Published episodes:** listed from Mongo; non-stage → "قريبًا"; stage without timings → "قريبًا".

## Open TODOs
- Wire real episode timings/audio into `LibraryEpisodeView`
- Transcript player (14c) next epic
- Cloudinary portraits; script model `hook_line` generation
- Brief `format` editor / 14e beat templates

## Phone test (Omar)
1. Enable v2 + v2-dev flags.
2. Open `/v2-dev/stage-player` (390px) — hook → play → highlight / Pois. flash → النص كله → end.
3. Open `/library` → fixture card → same shell.
4. Confirm no Flicker on "Pois."; accents teal/gold; no website wordmark.
