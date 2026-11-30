# 14f · Library "stage" player (two speakers on screen) + speaker highlight

Status: plan, 2026-11-30. Author: Omar + Claude. Implementation: Cursor.

Companion to `14`, `14c`, `14e`. Where this file disagrees with `14c` about the player layout for the formats listed in §1, **this file wins**. No code in this document by design.

Design refs (copy into `design/reference/library/stage/`):

| Ref | Stitch export | Screen |
|---|---|---|
| S-hook | `_24/frame_1_hook_mobile_app_a_z_talkie` | Episode intro / hook card |
| S-a | `_24/frame_2_speaker_a_is_talking_9_16_a_z_talkie` | Stage player, speaker A talking |
| S-b | `_24/frame_3_speaker_b_is_talking_9_16_a_z_talkie` | Stage player, speaker B talking, with a word chip |
| S-end | `_25` | End of episode ("٣ جمل من المكالمة دي") |
| L-home2 | `_26` | Library home with format chips |

Background everywhere: `#F8FAF9` (theme `paper`).

---

## 1. Which episodes use the stage player

- **Stage player:** `phone_call` and `chat` (exactly two main voices). A third voice that speaks only a few lines (a recorded message, a third person joining) is shown as a small chip in the middle, not a third portrait.
- **Transcript player (`14c`):** `situation`, `gym`, `queue`, `class`, `radio` (three or more voices, or a scene image).
- The format decides it; there is no per-episode switch in v1.

## 2. Layout (from S-a / S-b)

- **Speaker A** (the far side of the call, or the first host): portrait in an organic blob in the top-right corner, bleeding off the edges; two layers (`#e2efea` outer, `#defaf3` inner).
- **Speaker B** (the learner, or the second host): mirrored blob in the bottom-left corner (`#e2efea` outer, `#d8f4ed` inner).
- **Middle:** the live caption block (§4).
- **Pinned player** at the bottom over the lower blob: time, track, speed, "كرر الجملة", back 5 s, play/pause, forward 5 s, volume (as in S-a, see fixes in §7).
- Back button top-left (RTL: top start).

## 3. Speaker highlight (new)

Each speaker has an **accent colour**: speaker A teal `#00685f`, speaker B gold `#b8955a` (stored on the episode cast as `accent`, so later formats can use other pairs). The current line's speaker comes from the line timings (`14` §2.7).

**Active speaker**
- The blob gets a ring in the speaker's accent: 3px solid plus a soft halo (the same colour at about 15% opacity, 8px wide).
- The portrait is full colour and scales from 0.97 to 1.0 (200 ms, ease-out).
- The emotion strokes next to the head are visible and pulse gently while the line plays (opacity 0.6 ↔ 1, 900 ms).
- A small name chip on the blob edge in the accent colour: "Carlos", "إنت".
- The waveform and the current-word underline in the caption use the same accent.

**Inactive speaker**
- No ring, portrait at 55% opacity with about 40% grayscale, scale 0.97, strokes hidden, name chip muted (`#3d4947` on white).

**Rules**
- The switch happens at the line's start time from the timings, not when the previous line ends, so cut lines and overlaps (`14e` §4.3) switch at the right moment.
- **Short lines** (backchannels, or any line under 500 ms): don't swap the whole highlight; only flash the speaker's name chip, so the screen doesn't flicker.
- **Narrator or third voice:** both portraits go inactive, and a small chip with the third voice's name or a phone/radio icon shows above the caption.
- **Paused:** the last speaker stays highlighted, the strokes stop pulsing.
- **Reduced motion** (system setting): no scale, no pulse; ring and opacity only.
- The highlight state comes from one hook driven by the audio clock, shared with the caption and the waveform, so the three never drift apart.

## 4. Caption block and the transcript

The user rule is that the transcript is always visible and the spoken line is highlighted. On the stage player that means:

- **Current line**, large (Manrope ExtraBold, 2 lines max, wraps to 3 only when needed), with the spoken word underlined in the speaker's accent.
- **Previous line** above it, small and faded (`#3d4947` at 60%), with the speaker's name, so the conversation flow stays readable.
- **Arabic meaning** under the current line, hidden by default behind "المعنى", shown always when "اظهر المعنى كله" is on (same setting as `14` §2.8).
- **"النص كله ⌃"** handle above the player opens the full transcript as a bottom sheet (every line with avatar, name, play, "المعنى"; the current line highlighted with `#d8f4ed`; tapping a line jumps the audio there). The sheet can stay open while listening and follows the current line.
- **Word chip (S-b):** when a line contains a word or chunk marked as key for the episode (the token list from LA4; the admin can star tokens), a chip appears under the caption: TL · `say` · meaning, with "ضيفها" on tap. At most one chip at a time.
- **Tap any word** in the current or previous line → the word sheet (`14c` L-word), audio pauses.
- **Waveform:** bars driven by the live audio level of the playing line (Web Audio analyser on the audio element), in the speaker's accent; played bars full colour, the rest pale.
- No quotation marks around the caption or the Arabic line (S-a and S-b show «» and "" — remove them).

## 5. Portraits (images)

- New image kind for stage episodes: **`portrait`**, one per main speaker per episode, key `library.pt-PT.<slug>.portrait-<speaker>`, 3:4, the character from the chest up holding a phone (phone_call) or sitting on a sofa (chat), in the episode's place.
- Style: the house style (ink + watercolour), with the edges fading softly so it sits inside the blob; generic place, no tiles, flags, landmarks or readable text (S-a shows decorative wall tiles behind Carlos: not allowed by `00` §10).
- Optional later: expression variants keyed to `delivery` (`14e` §4.2), e.g. `portrait-carlos-surprised`. Not in v1.
- Generated through the existing pipeline from the episode's Images stage (`14d` LA8); the image manifest for `phone_call` and `chat` adds the two portraits and drops the 16:9 scene.
- Missing portrait → the blob shows the speaker's initial on the inner colour.

## 6. Hook card and end screen

- **S-hook** is the screen shown before playback starts (and later the first frame of TikTok clips): the format and level pill, the hook line in TL and Arabic (from the episode field `hook_line`: the most surprising line, picked by the script model, editable in admin), and a "PODCAST" / "مكالمة" tag, the two portraits in their blobs, and a big play button. Tapping play starts the episode.
- **S-end** follows `14` §2.8 "جمل هتحتاجها": the 2–4 learner lines from the real moments (the design shows 3), each with play **and "ضيفها"** (missing in the design), the CTA card replaced in-app by "اسمعها تاني" and "الحلقة الجاية" (the "aztalkie.com" card is for TikTok clips only), the optional collapsed "فهمت إيه؟" and the next-episode line.

## 7. Fixes to the Stitch exports

- **S-a / S-b:** "Repeat" → "كرر الجملة"; remove the quote marks; the Arabic line must not break in the middle of a phrase (balance the wrap); the A-Z Talkie wordmark is for TikTok clips only, not the app; add the previous line, the "النص كله" handle and the speaker highlight of §3.
- **S-hook:** keep; the wordmark only in the TikTok version.
- **S-end:** add "ضيفها" per line; in-app buttons as in §6.
- **L-home2:** one "المكتبة" header, not two; broken image icons are placeholders (use the ImageSlot); the level chips and format chips as designed; no CEFR labels.

## 8. Data additions

- Episode: `hook_line` (line index), `layout` (derived from format: `stage` | `transcript`), cast `accent`, starred tokens (`key: true`) for word chips.
- Script prompt (`14d` LA3) also returns `hook_line`; admin can change it.
- Image manifest: `portrait-<speaker>` for stage episodes (§5).

## 9. Tasks for Cursor

Prompt (one task per session):

> Read docs/az-talkie-v2/14f-library-stage-player.md (whole), 14-library.md §2.7–2.8, 14c-library-design.md, 14e-library-formats.md §4, AGENTS.md and the design refs in design/reference/library/stage/. Implement task **LS-x only**. Build from the Stitch screens with the fixes in §7. Colours only from the theme tokens in `app/(v2)/v2.css`. Never write Portuguese or Arabic content yourself. Write the tests the task asks for. Stop when "Done when" is met and list the files you changed.

**LS1 · Audio clock and speaker state**
- Do: one shared hook from the audio element and the line/token timings that returns the current line, current token, active speaker, and "short line" flag; used by caption, waveform and highlight.
- Tests: the active speaker switches at the next line's start time even when lines overlap; a 300 ms backchannel sets the short-line flag; seeking updates all three at once.
- Done when: a debug page shows the current line, word and speaker in sync with a built episode's audio.

**LS2 · Stage layout and speaker highlight**
- Do: §2 and §3: blobs, portraits (or initials), rings, halo, scale, opacity/grayscale, strokes, name chips, third-voice chip, paused state, reduced motion.
- Tests: the inactive speaker has the dimmed style; a short line only flashes the chip; reduced motion removes scale and pulse.
- Done when: on Omar's phone the landlord call switches the highlight cleanly between Carlos and the learner, with no flicker on short replies.

**LS3 · Caption block, waveform, transcript sheet**
- Do: §4: current and previous line, accent underline on the spoken word, meaning toggle, word chip for starred tokens, tap-a-word sheet, live waveform, "النص كله" sheet that follows the current line and jumps on tap.
- Tests: the underline follows the token timings; the sheet scrolls to the current line; tapping a line in the sheet seeks the audio there.
- Done when: Omar can follow the whole call on the stage view and open the full transcript at any moment.

**LS4 · Hook card and end screen**
- Do: §6: hook card from `hook_line` with the two portraits and play; end screen with "جمل هتحتاجها" (play + ضيفها), optional questions, "اسمعها تاني" / "الحلقة الجاية".
- Done when: the landlord call opens on its hook card and ends on the phrases screen.

**LS5 · Admin and images**
- Do: `hook_line` in the script output and editable in admin; star tokens in the Tokens stage; `accent` on the cast; the portrait image kind in the manifest and the Images stage for stage episodes.
- Done when: Omar picks a hook line, stars two words and generates both portraits for the landlord call from admin.
