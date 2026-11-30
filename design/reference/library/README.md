# Library design references

Source: Stitch export `stitch_bilingual_grammar_notebook_app` (15). Mapped per `docs/az-talkie-v2/14c-library-design.md`.

| Ref | Folder | Screen |
|---|---|---|
| L-home | L-home / stitch_mint | Library home |
| L-story | L-story / a_farm_cia_2 | Story player |
| L-podcast | L-podcast / root screen.png | Podcast player |
| L-word | L-word / d_i | Word sheet |
| L-end | L-end / a_farm_cia_1 | End of episode |
| L-deck | (missing) | Build from custom-deck detail |

Colors: Stitch mint (`app/(v2)/v2.css`). Build with the fixes in 14c §3.

## Stage player

Source: Stitch exports `_24`, `_25`, `_26`. Spec: `docs/az-talkie-v2/14f-library-stage-player.md` (companion `14e`). Where 14f disagrees with 14c about player layout for the formats below, **14f wins**.

**Layout by format (14f §1):** `phone_call` and `chat` use the stage player; `situation`, `gym`, `queue`, `class`, and `radio` use the transcript player (`14c`).

| Ref | Folder | Screen |
|---|---|---|
| S-hook | stage/stage-hook | Episode intro / hook card |
| S-a | stage/stage-speaker-a | Stage player, speaker A talking |
| S-b | stage/stage-speaker-b | Stage player, speaker B talking, with a word chip |
| S-end | stage/stage-end | End of episode ("٣ جمل من المكالمة دي") |
| L-home2 | stage/library-home-formats | Library home with format chips |

Background: `#F8FAF9` (theme `paper`).

### Fixes when building from these refs (14f §7)

- **S-a / S-b:** "Repeat" → "كرر الجملة"; remove the quote marks; the Arabic line must not break in the middle of a phrase (balance the wrap); the A-Z Talkie wordmark is for TikTok clips only, not the app; add the previous line, the "النص كله" handle and the speaker highlight of 14f §3.
- **S-hook:** keep; the wordmark only in the TikTok version.
- **S-end:** add "ضيفها" per line; in-app buttons "اسمعها تاني" and "الحلقة الجاية" (the "aztalkie.com" card is for TikTok clips only); optional collapsed "فهمت إيه؟" and the next-episode line.
- **L-home2:** one "المكتبة" header, not two; broken image icons are placeholders (use the ImageSlot); the level chips and format chips as designed; no CEFR labels.
