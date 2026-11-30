# Checkpoint · Phase 1 (LS1 audio clock)

## Files
- `lib/v2/library/player/resolveClockState.ts`
- `components/v2/library/player/useLibraryAudioClock.ts`
- `app/(v2)/v2-dev/stage-clock/page.tsx`
- `app/(v2)/v2-dev/stage-clock/StageClockClient.tsx`
- `tests/v2-library-ls1-clock.test.ts`

## Works
- Pure resolver: overlap-safe speaker switch, short-line flag, pause keeps highlight
- Hook: fixture timer + audio element modes, seek(line|time)
- Tests: 5/5 pass
- Dev page `/v2-dev/stage-clock` shows line/word/speaker with fixture play

## Skipped
- No real audio file yet (fixture mode only)
