---
name: az-talkie
colors:
  surface: '#e4fff9'
  surface-dim: '#c5e0da'
  surface-bright: '#e4fff9'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#def9f4'
  surface-container: '#d8f4ee'
  surface-container-high: '#d3eee8'
  surface-container-highest: '#cde8e3'
  on-surface: '#061f1c'
  on-surface-variant: '#3e4947'
  inverse-surface: '#1d3531'
  inverse-on-surface: '#dbf6f1'
  outline: '#6e7977'
  outline-variant: '#bec9c6'
  surface-tint: '#066a61'
  primary: '#004e47'
  on-primary: '#ffffff'
  primary-container: '#00685f'
  on-primary-container: '#93e4d8'
  inverse-primary: '#85d5c9'
  secondary: '#775a25'
  on-secondary: '#ffffff'
  secondary-container: '#ffd796'
  on-secondary-container: '#795c27'
  tertiary: '#004f39'
  on-tertiary: '#ffffff'
  tertiary-container: '#00694d'
  on-tertiary-container: '#90e6c1'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#a1f1e5'
  primary-fixed-dim: '#85d5c9'
  on-primary-fixed: '#00201d'
  on-primary-fixed-variant: '#005049'
  secondary-fixed: '#ffdeaa'
  secondary-fixed-dim: '#e7c182'
  on-secondary-fixed: '#271900'
  on-secondary-fixed-variant: '#5c420e'
  tertiary-fixed: '#9df4cf'
  tertiary-fixed-dim: '#82d7b4'
  on-tertiary-fixed: '#002116'
  on-tertiary-fixed-variant: '#00513b'
  background: '#e4fff9'
  on-background: '#061f1c'
  surface-variant: '#cde8e3'
typography:
  portuguese-hero:
    fontFamily: Newsreader
    fontSize: 32px
    fontWeight: '500'
    lineHeight: 40px
    letterSpacing: -0.01em
  portuguese-card:
    fontFamily: Newsreader
    fontSize: 24px
    fontWeight: '500'
    lineHeight: 32px
  portuguese-inline:
    fontFamily: Newsreader
    fontSize: 17px
    fontWeight: '500'
    lineHeight: 24px
  headline-md:
    fontFamily: Noto Sans
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 28px
  title-sm:
    fontFamily: Noto Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Noto Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: Noto Sans
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 24px
  body-sm:
    fontFamily: Noto Sans
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
  label-lg:
    fontFamily: Manrope
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
  label-md:
    fontFamily: Manrope
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Manrope
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 12px
  margin: 16px
  space-xs: 4px
  space-sm: 8px
  space-md: 12px
  space-lg: 16px
  space-xl: 24px
  space-2xl: 32px
---

## Brand & Style

This design system supports a mobile-first, conversational language-learning experience for Egyptian Arabic speakers learning European Portuguese. The interface is **right-to-left (RTL)** for Arabic navigation, explanations, and chat, with **left-to-right (LTR)** embedded Portuguese text rendered in a refined editorial serif.

The visual language blends **Minimalism** with **Soft Tactile / Modern Editorial** warmth:
- **Warm & Encouraging:** Language learning feels like texting a patient, knowledgeable tutor ("Nour"). Mistakes and near-misses are framed gently using warm sand-gold rather than harsh red.
- **Calm & Focused:** A soft mint-paper canvas with faint ambient gradients keeps cognitive load low during reading and listening exercises.
- **Editorial Clarity:** European Portuguese words are treated with typographic respect—large, high-contrast serif type on crisp white cards—making unfamiliar orthography and accents easy to scan.

## Colors

The palette is built on a **light-mode "Stitch mint"** foundation that balances clinical legibility with organic warmth.

- **Canvas & Ambient Orbs:** The app background is soft mint paper (`#f8faf9`), accented by two very faint, heavily blurred ambient orbs (`#89f5e7` and `#7bf9ca`) at low opacity to give the thread subtle depth without distracting from text.
- **Surfaces:** Lesson cards and learner bubbles sit on pure white (`#ffffff`) with a crisp hairline border (`#e2efea`).
- **Primary Teal (`#00685f`):** Used for primary actions, active states, progress indicators, and inline Portuguese words inside Nour's Arabic bubbles. Pressed states shift to `#008378`.
- **Tinted Fills:** Soft teal (`#d8f4ed`) is used for subtle active fills and highlights, while tip/coach wash (`#defaf3`) is reserved for Nour's chat bubbles.
- **Ink & Neutrals:** Primary text uses deep ink (`#061f1c`), secondary text uses `#3d4947`, and neutral outlines (such as unselected reply chips) use `#bcc9c6`.
- **Feedback Semantics:**
  - **Success (`#006c4f`):** Correct answers and completed milestones.
  - **Near-Miss & Corrections (`#b8955a`):** Warm sand-gold is used exclusively for gentle corrections and near-misses. **Never use red** for learner mistakes.

## Typography

The type system pairs three distinct scripts and roles to separate **Portuguese**, **Egyptian Arabic**, and **UI chrome**:

1. **European Portuguese (`Newsreader`):** Rendered in an elegant, high-contrast serif. On word cards and story headers, it is set large (`24px–32px`) so learners can clearly distinguish diacritics (e.g., `ã`, `õ`, `ç`, `ê`). Inside Nour's Arabic chat bubbles, inline Portuguese words are set in `Newsreader` (`17px`), colored primary teal (`#00685f`), and wrapped in an **LTR** span (`dir="ltr"`).
2. **Egyptian Arabic (`Noto Sans` / Noto Sans Arabic):** Used for all conversational prose, explanations, and lesson prompts. Line heights are generous (`24px–26px`) to accommodate Arabic ascenders and descenders comfortably.
3. **UI & Metadata (`Manrope` / `Inter`):** Used for compact labels, segmented controls, progress counters, and numeric badges.

## Layout & Spacing

The app uses a **single-column fluid mobile layout** optimized for thumb-friendly reading and tapping in an RTL chat stream.

- **Spacing Scale:** Strictly adheres to a `4 / 8 / 12 / 16 / 24 / 32px` rhythm.
- **Outer Margins:** `16px` (`margin`) on both left and right edges of the chat thread.
- **Vertical Rhythm:**
  - `8px` (`space-sm`) between consecutive bubbles from the same speaker or between reply chips.
  - `16px` (`space-lg`) between distinct turns (e.g., Nour's bubble to a full-width lesson card).
  - `24px` (`space-xl`) internal padding for full-width lesson cards.
- **Bidirectional Alignment:** In RTL mode, Nour's bubbles align to the **right** (RTL start) and the learner's bubbles align to the **left** (RTL end). Full-width lesson cards span the entire content width (`100%` minus the `16px` outer margins).

## Elevation & Depth

Depth is achieved through **subtle tonal layering** and **extra-diffused ambient shadows**, keeping the interface airy and paper-like:

- **Base Canvas:** Soft mint paper (`#f8faf9`) with two faint, blurred ambient orbs (`#89f5e7` and `#7bf9ca`).
- **Tonal Surfaces:** Nour's chat bubbles sit directly on the canvas using the `#defaf3` tip/coach wash with **no shadow** and **no border**, distinguishing them as conversational guidance.
- **Elevated Cards:** Full-width lesson cards (word cards, checks, story blocks) and learner bubbles sit on `#ffffff` with a `1px` hairline border (`#e2efea`) and a soft, tinted ambient shadow: `0 8px 24px rgba(6, 31, 28, 0.06)`.

## Shapes

The shape language uses **generous, friendly radii** tailored to each component tier:

- **Lesson Cards:** `28px` corner radius for full-width white cards, giving them a tactile, collectible feel.
- **Chat Bubbles:** `20px` corner radius for both Nour's and the learner's bubbles, with **no tails** for a clean, modern messaging aesthetic.
- **Interactive Rows & List Items:** `14px` corner radius for selectable answer rows inside check cards.
- **Reply Chips & Pills:** `9999px` (fully round) for quick-reply chips, segmented toggles, and status badges.

## Components

### 1. Header
- **Structure (RTL):** Back arrow on the right (RTL start), followed by the day title, a thin segmented progress bar, a two-option pill toggle (`شات | صفحات`), and a speaker/mute icon on the left (RTL end).
- **Progress Bar:** Thin (`4px` height), segmented by lesson steps. Active/completed segments use `#00685f`; upcoming segments use `#e2efea`.

### 2. Chat Bubbles
- **Nour's Bubbles (RTL Start / Right):** Background `#defaf3`, radius `20px`, no tail, `12px 16px` padding. Egyptian Arabic text in `#061f1c`; inline Portuguese words in `Newsreader` `#00685f` (`dir="ltr"`).
- **Learner's Bubbles (RTL End / Left):** Compact, white `#ffffff` background, `1px` hairline border `#e2efea`, radius `20px`, no avatar.

### 3. Lesson Cards (Full-Width)
- **Container:** White `#ffffff`, hairline border `#e2efea`, radius `28px`, shadow `0 8px 24px rgba(6, 31, 28, 0.06)`, `24px` padding.
- **Word Cards:** Display the Portuguese word/phrase large in `Newsreader` (`24px–32px`, `dir="ltr"`), accompanied by Egyptian Arabic translation and an inline audio play button in `#00685f`.
- **Check Cards:** Present a prompt with selectable rows (`14px` radius). Correct selections highlight in `#006c4f` / `#d8f4ed`; near-misses or gentle corrections highlight in warm sand-gold `#b8955a`.

### 4. Reply Chips
- **Placement:** Sit directly beneath the latest bubble or card in a horizontal wrapping row (`8px` gap).
- **Styling:** Fully round (`9999px`). Secondary/exploratory chips are outlined (`1px solid #bcc9c6`, `#061f1c` text). The primary/recommended action chip is filled with `#00685f` and white text (`#008378` when pressed).

### 5. Buttons & Toggles
- **Primary Button:** Filled `#00685f` (`#008378` pressed), white text, `9999px` radius, `Manrope` `14px` semibold.
- **Segmented Toggle (`شات | صفحات`):** Pill-shaped container (`9999px`) with `#d8f4ed` or `#e2efea` track and a crisp white `#ffffff` active thumb.