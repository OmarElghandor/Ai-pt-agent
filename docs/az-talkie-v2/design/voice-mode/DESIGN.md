---
name: Lisbon Rehearsal (Tonal Immersion)
colors:
  surface: '#e5fff8'
  surface-dim: '#c4e0d9'
  surface-bright: '#e5fff8'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#defaf3'
  surface-container: '#d8f4ed'
  surface-container-high: '#d2eee7'
  surface-container-highest: '#cde8e2'
  on-surface: '#061f1c'
  on-surface-variant: '#3d4947'
  inverse-surface: '#1c3530'
  inverse-on-surface: '#dbf7f0'
  outline: '#6d7a77'
  outline-variant: '#bcc9c6'
  surface-tint: '#066a61'
  primary: '#00685f'
  on-primary: '#ffffff'
  primary-container: '#008378'
  on-primary-container: '#f4fffc'
  inverse-primary: '#85d5c9'
  secondary: '#006c4f'
  on-secondary: '#ffffff'
  secondary-container: '#78f6c7'
  on-secondary-container: '#007153'
  tertiary: '#00694c'
  on-tertiary: '#ffffff'
  tertiary-container: '#008561'
  on-tertiary-container: '#f5fff7'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#89f5e7'
  primary-fixed-dim: '#85d5c9'
  on-primary-fixed: '#00201d'
  on-primary-fixed-variant: '#005049'
  secondary-fixed: '#7bf9ca'
  secondary-fixed-dim: '#82d7b4'
  on-secondary-fixed: '#002116'
  on-secondary-fixed-variant: '#00513b'
  tertiary-fixed: '#71fbc7'
  tertiary-fixed-dim: '#83d7b3'
  on-tertiary-fixed: '#002115'
  on-tertiary-fixed-variant: '#00513a'
  background: '#e5fff8'
  on-background: '#061f1c'
  surface-variant: '#cde8e3'
typography:
  headline-lg:
    fontFamily: IBM Plex Sans
    fontSize: 1.875rem
    fontWeight: '700'
    lineHeight: 2.25rem
  headline-md:
    fontFamily: IBM Plex Sans
    fontSize: 1.25rem
    fontWeight: '700'
    lineHeight: 1.75rem
  headline-sm:
    fontFamily: IBM Plex Sans
    fontSize: 1.125rem
    fontWeight: '600'
    lineHeight: 1.5rem
  title-md:
    fontFamily: Newsreader
    fontSize: 1.125rem
    fontWeight: '600'
    lineHeight: 1.5rem
  body-lg:
    fontFamily: Newsreader
    fontSize: 1.125rem
    fontWeight: '500'
    lineHeight: 1.6rem
  body-md:
    fontFamily: IBM Plex Sans
    fontSize: 0.875rem
    fontWeight: '400'
    lineHeight: 1.35rem
  body-sm:
    fontFamily: IBM Plex Sans
    fontSize: 0.75rem
    fontWeight: '400'
    lineHeight: 1.1rem
  label-md:
    fontFamily: IBM Plex Sans
    fontSize: 0.75rem
    fontWeight: '600'
    lineHeight: 1rem
  label-sm:
    fontFamily: IBM Plex Sans
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
  label-xs:
    fontFamily: IBM Plex Sans
    fontSize: 10px
    fontWeight: '500'
    lineHeight: 12px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-mobile: 1rem
  margin: 2.5rem
  margin-mobile: 1.25rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

A context-rich language immersion platform designed for high-stress spoken rehearsal (European Portuguese for Arabic speakers). The brand evokes an authentic travel-sketchbook aesthetic combined with contemporary educational calm: sunlit Atlantic mineral tones, azulejo tile teals, soft sage greens, and warm paper textures.

The visual style merges **Warm Editorial Minimalism** with **Tonal Glassmorphism**:
- Soft, non-aggressive surfaces that reduce cognitive anxiety during real-time speech.
- Editorial pairing of a literary serif for target-language phrases with an authoritative, legible sans-serif for instructional Arabic/Latin UI.
- Ambient teal depth rings and soft layered containers rather than harsh drop shadows.

## Colors

The palette revolves around deep Portuguese Atlantic teal (`#00685f`), mint wash container layers (`#d8f4ed` to `#defaf3`), and crisp card surfaces (`#ffffff`). 

- **Primary (`#00685f` / `#008378`)**: Used for the primary active audio controls, user dialogue bubbles, prominent action states, and key navigational milestones.
- **Secondary / Container (`#006c4f` / `#78f6c7`)**: Highlights active mission prompts, verified badges, and target expression achievements.
- **Surface Tonal Scale**: Graded from `#ffffff` (interactive cards, dock surface) through `#defaf3` and `#d8f4ed` for nested quote blocks and conversational turns.
- **Text & Outlines**: Neutral slate-teal (`#061f1c` on-surface, `#3d4947` variant, and `#bcc9c6` for low-contrast borders).

## Typography

The interface employs a deliberate bi-scriptural pairing:
1. **IBM Plex Sans / IBM Plex Sans Arabic**: Serves as the primary operational UI font, structural header font, and metadata label font. Ensures exceptional legibility across dense RTL Arabic scripts.
2. **Newsreader**: Applied specifically to Portuguese phrases, quotes, and authentic dialogue expressions. Gives conversational text a cultured, literary cadence distinct from instructional chrome.

- **Scale Rhythm**: Dialogue statements use `1.125rem` serif body, secondary translations rest at `0.75rem` sans, and operational badges scale between `10px` and `11px` uppercase/medium weight.

## Layout & Spacing

The screen utilizes a centralized column layout constrained to a maximum width of `42rem` (672px / `max-w-2xl`), optimized for hand-held conversational rehearsal while feeling balanced on tablet and desktop viewports.

- **Outer Margins**: `1.25rem` (`20px`) on mobile devices, widening to `2.5rem` (`40px`) on desktop.
- **Internal Gutters**: `1rem` horizontally between adjacent chips and conversational elements.
- **Vertical Rhythm**: Generous bottom padding (`pb-44` / 11rem) to account for the persistent elevated voice recording dock.

## Elevation & Depth

Visual hierarchy is constructed primarily through **Tonal Surface Layering** and **Subtle Low-Contrast Outlines** (`border-outline-variant/30` to `/50`):

- **Level 0 (Backdrop)**: Mint-tinted canvas `#f7faf9` / `#e5fff8`.
- **Level 1 (Structural Canvas)**: Card containers in pure white (`#ffffff`) or tint-cast surface low (`#defaf3`).
- **Level 2 (Active Interactive Nodes & Chat Bubbles)**: Elevated via `shadow-xs` or `shadow-sm` with 0.5px subtle borders.
- **Floating Overlays & Controls**: Sticky headers and bottom voice docks utilize frosted translucent materials (`backdrop-blur-md` with 95% opacity white/surface-container-lowest), bordered by hairline dividers.
- **Pulsing Halo**: Voice action button projects a teal-tinted focus ping (`rgba(0, 104, 95, 0.4)`) indicating active audio readiness.

## Shapes

The interface balances organic, friendly curvatures with structured editorial cards:
- **Chips & Pills**: Completely circular (`rounded-full`) for badges, progress tracker dots, audio triggers, and the primary recording button.
- **Cards & Visual Headers**: `rounded-2xl` (1rem to 1.5rem) on scene cards, collapsible drawers, and conversational bubbles.
- **Dialogue Asymmetry**: Conversation speech bubbles use directional flattened corners (e.g. `rounded-tr-xs` for counterparty messages, `rounded-tl-xs` for learner messages) to intuitively establish speech directionality in RTL layout.

## Components

### Buttons & Interactive Controls
- **Voice Action Button**: A 68px circular button filled with gradient `from-primary to-primary-container`, hosting an centered audio mic icon, enveloped in an expanding tonal pulse ring.
- **Audio Playback Buttons**: 28px–32px circular buttons (`rounded-full`) in either high-contrast surface container or solid primary fills with active scale transitions (`active:scale-95`).
- **Secondary Helper Buttons**: Low-profile pill buttons (`px-2.5 py-1 rounded-full bg-surface-container`) displaying small 14px icons alongside compact labels.

### Conversation Stream
- **Counterparty Message**: Rooted on a 40px avatar disc (`DA`), rendered in `surface-container-low` with subtle outline border, featuring top-line original Portuguese serif text and secondary muted Arabic script below a hairline divider.
- **Learner Audio Message**: Inverted fill in solid `primary` (`#00685f`), white typography, containing an embedded voice playback scrubber bar and verified target phrase indicator pills (`bg-secondary-container/50`).

### Vocabulary Chips & Drawers
- **Accordion Wrapper**: `rounded-xl` with hairline borders, revealing a 2-column grid of phrase chips.
- **Phrase Chip**: Dual-script vertical stack; active phrase highlighted with a 2px primary border, surface ring, and status tag (`دورك الآن`).

### Progress Trackers
- **Mission Tracker**: Horizontal inline indicators pairing summary fraction counts (`٢ من ٤`) with 10px circular step nodes—solid teal for completed targets, outlined hollows for pending steps.