# 20 · Work deck tab: «Mãos à obra» with its own review

Status: plan, 2026-11-28. App: **az-talkie** (A-Z Talkie). Author: Omar + Claude. Implementation: Cursor.

Read first: `12-custom-decks.md` (official decks §6, deck review §2.6, tabs §2.7), `17-item-weights.md` (weight §4, priority score §6, cards §7), `00-decisions.md` §5, `AGENTS.md`. Where this doc disagrees with `12` §2.7 about the deck tabs, **this doc wins**, and task T0 writes the change into `00` and `12`.

No code in this document by design.

---

## 1. The feature in one paragraph

The flashcards module gets a new tab, **«الشغل»**, that holds one official deck: **«Mãos à obra» · كلام الشغل والتعليمات** (153 items: everyday action verbs, instruction chunks, classroom survival phrases, position words, descriptions, work objects). The tab has **its own review session**, separate from the daily deck and from the other decks, ranked by item weight. Goal: Omar is ready to follow a hands-on course taught in Portuguese on **2027-01-18**, and every learner gets the everyday "do this, put that there, it doesn't work" language that lessons cover late.

Source data: `content/v2/plan/pt-PT.deck.everyday-actions.json` (next to `pt-PT.core-items.json`).

---

## 2. Decisions

### 2.1 A tab, not just a deck

- Deck tabs become: **المواقف · الشغل · الأفعال · مواضيع · من المتعلمين**.
- Official decks get an optional field `tab`. «Mãos à obra» has `tab: work`. A deck with a `tab` shows **only** in its tab, never in «مواضيع».
- This keeps the door open for later decks with their own tab (e.g. a technical solar deck) without new code: a new tab id + its label is config, not a new screen.

### 2.2 Items and weights

- Import follows `12` §2.1 with a **strict** core match: auto-link only when the normalised lemma **and** the `pos` match a lesson/core item. Near matches (same lemma with a different pos; lemma without a trailing preposition like `de`/`em`; a phrase whose head word is a core item) are **printed for Omar to decide manually** and are never auto-linked.
- On an exact core hit, the deck points at that official id; the JSON's `priority` / `target` / `survival` are ignored for it (core wins).
- Otherwise the word becomes (or updates) an item in the shared pool with `status: official`, `source: work_deck`. If a pool item with the same key already exists, keep its id — never create a second item — and write the authored fields.
- The JSON gives `priority`, `target`, `survival` per item. These are **authored values**: imported as approved (Omar already reviewed them), editable later in admin.
- **The weight job computes `weight` for these items with the same formula as core items** (`17` §4): priority + frequency + survival + chunk. `reuse_count` counts lessons that use the item (0 for most). The fixed weight 30 of `17` §4 stays only for learner-made custom items.
- `group` from the JSON is kept on the deck's item list (not on the item), so the same word can sit in different groups in different decks.
- Import lands the deck as `status: published` with `tab: work`. «مواضيع» always excludes any deck that has a `tab`; the deck appears under «الشغل» instead.
- On pool create/update, fill `say` from the pronunciation letter table (`lib/v2/content/translit`) — deterministic code, never the model. Exact core hits are not rewritten. Learners still do not see Arabic-letter `say` in the UI (`00` §2).
- Re-running the import **prints a diff (added / removed / changed) before writing**, then updates by stable `key`; the JSON is the source of truth.

### 2.3 The tab's own review

- One entry: **«راجع كلام الشغل»** at the top of the tab, plus the deck tile under it. Both open the **deck listing** first (`/cards/deck/official:…`, with `?group=` when a chip other than الكل is selected). Review starts from that page’s CTA (`/cards/review?deck=…&group=…`).
- **Session = due cards first, then new cards.** At most **10 new cards a day per group** when `group` is set (`YYYY-MM-DD:groupId` on `new_cards_by_day`); full-deck review keeps the deck-wide day key (env `WORK_DECK_NEW_PER_DAY`, default 10). At that pace the 153 items are all introduced in about 16 days, well before 2027-01-18.
- **Order: priority score** (`17` §6: weight × learner need), highest first. So essential + survival items (Não percebi, Pode repetir?, Cuidado!, Está bem assim?) come first, situational words last.
- **No session size cap other than due + new**; if due cards pass 40 in one day, the lowest scores wait for tomorrow (same "drop from the bottom" rule as `17` §7.3).
- **Group filter (optional chips):** «الكل · أفعال · تعليمات · الفصل · المكان · وصف · حاجات». Default «الكل». Chips filter the tab; group rows open that group’s listing. The session filter never changes the SRS.
- Same card screen, same buttons (صعب / متوسط / سهل / عارفها), front = `tl` + audio. Examples show on the back for words, verbs, **and phrases**. **understand** items never get the Arabic → Portuguese direction (`17` §7.5).
- Ratings go through `POST /api/v2/answers` like every card.

### 2.4 Separate from the daily deck, one SRS

- Items in this tab are **never added** to the daily curriculum deck (`12` §2.6 stays).
- Item state is still **one per user × item**. If «fazer» is both a lesson item and in this deck, reviewing it in either place updates the same state.
- **No double review in one day:** an item already rated today anywhere is skipped in the other session.
- Graduation: official lesson items keep their own rule; deck-only items follow `12` §2.6 (interval ≥ 21 days) for produce, `17` §8.3 for understand.

### 2.5 What the learner sees

- Tab header: deck title, «بتقولها N · بتفهمها M» for this deck only (same counts as home, `17` §9.1), and today's line «النهارده: X للمراجعة · Y جديد».
- Group sections under the header, each with its title and «N من M» learned. Tapping a group opens its **listing** (filtered deck detail); the listing CTA starts review for that group. No percentages, no backlog counts (`00` §5).
- End screen: the stage-up list in weight order (`17` §7.6).
- **Streak:** finishing a work-deck session (at least 10 cards rated) counts for the day (`12` §2.6).

### 2.6 Audio and images

- Audio: lazy through `/api/tts`, Azure pt-PT voice, like other cards. Examples also get a play button.
- Images: nouns, verbs and adjectives get images through the deck image pipeline (`12` §2.10), global keys `word.<concept_en>`, reused when they already exist. Phrases get none. No automatic threshold for this deck: the admin presses «ولّد الصور» when ready. Cards show the placeholder until then.

### 2.7 Admin

- The deck appears in the existing official decks admin with its tab, groups, item weights and `weight_why`.
- Admin can edit an item's text, `priority`, `target`, `survival` (weight recomputes), reorder or remove items, and re-run the import (it updates by key, never duplicates).

---

## 3. Data changes

- `v2_official_decks`: add `tab` (nullable string), stable `key` (for file import), `groups` `[{ id, title_ar }]`, and per item in the ordered list `group` (keep `item_ids` in sync).
- Shared pool items from this import: `status: official`, `source: work_deck`, authored `priority` / `target` / `survival`, computed `weight` / `weight_why` (T2).
- User-side: a per-user × deck counter for new cards today (reuse `v2_user_decks`). The work deck is **auto-added** to every learner's decks, so it needs no «ضيفه».

---

## 4. Tasks for Cursor

One task per session, in order, tests included, stop at "Done when". Prompt:

> Read `docs/az-talkie-v2/20-work-deck-tab.md` (whole), `12-custom-decks.md`, `17-item-weights.md`, `00-decisions.md` §5 and `AGENTS.md`. Implement task **T-x only**. Do not start the next task. The user id always comes from the session helper. Only `/api/v2/answers` writes item state. The priority score function is the shared one from `17`; do not write a second version. Never write Portuguese or Arabic content yourself; it comes from the JSON or from Omar. Write the tests the task asks for. Stop when "Done when" is met and list the files you changed.

**T0 · Write the decisions**
- Copy this doc into `docs/az-talkie-v2/`; update `12` §2.7 (tabs list, `tab` field) and add a line to `00` §5.
- Done when: docs updated, nothing else changed.

**T1 · Import**
- A one-command import of `pt-PT.deck.everyday-actions.json` into an official deck with `tab: work`, groups kept per item; **exact** core lookup only; near matches printed not linked; authored fields imported as approved; pool upsert by key (same id); `say` from the letter table on pool items; idempotent re-run that **prints the diff before writing**; deck lands as `published` under «الشغل»; «مواضيع» excludes decks with a `tab`.
- Tests: exact core match points at the official id; near matches are not auto-linked; re-running creates no duplicates; existing pool key is reused; pool items get `say` from the letter table; an item with `tl_f` keeps both forms; every item has a group; a deck with `tab` never appears in «مواضيع».
- Done when: the deck exists in admin with 153 items (or fewer if some matched existing ones, with the matches listed).

**T2 · Weights**
- Extend the weight job to official deck items (§2.2); custom learner items keep 30.
- Tests: an essential + survival phrase scores higher than a situational noun; the work-deck items are never 30 unless their parts sum to it; the same input always gives the same weight.
- Done when: Omar sees the deck's top 20 in admin and they are the essential/survival items.

**T3 · The «الشغل» tab and its session**
- The tab (§2.1, §2.5), the session (§2.3) with the group filter, auto-add for every learner, no double review in a day (§2.4), streak count; publish the work deck when the tab ships.
- Tests:
  - day 1 gives 10 new cards, and they are the 10 highest weights;
  - an item rated today in the daily deck does not appear in the work session the same day;
  - work-deck items never enter the daily deck;
  - a group filter only shows that group's cards;
  - an understand card never shows Arabic → Portuguese;
  - more than 40 due cards drops the lowest scores first.
- Done when: on his phone Omar opens «الشغل», finishes a session, and the first cards are Não percebi / Pode repetir? / Cuidado!.

**T4 · Images and audio**
- Audio on cards and examples; admin «ولّد الصور» for this deck using `12` §2.10, with missing count and estimated cost first.
- Done when: the deck's nouns and verbs show pictures and every card plays audio.
