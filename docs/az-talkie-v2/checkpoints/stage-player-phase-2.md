# Checkpoint · Phase 2 (LS2 layout + highlight)

## Files
- `lib/v2/library/player/speakerHighlight.ts`
- `components/v2/library/stage/SpeakerBlob.tsx`
- `components/v2/library/stage/StagePlayerBar.tsx`
- `components/v2/library/stage/StagePlayer.tsx`
- `app/(v2)/v2-dev/stage-player/*`
- `tests/v2-library-ls2-highlight.test.ts`

## Works
- Dual blobs with accent ring/halo, dim inactive, initials fallback
- Short-line chip flash without full highlight swap
- Reduced motion: no stroke pulse
- Player bar: seek, speed, كرر الجملة, ±5s, play/pause, volume
- `/v2-dev/stage-player` at 390px with fixture

## Skipped
- Real portraits (initials only)
- Emotion stroke art is simplified SVG
