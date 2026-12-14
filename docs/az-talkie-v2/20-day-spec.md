# 20 · Day spec (one file per day)

**Decision (2026-12-09).** Each lesson day is described by **one file**: `content/v2/spec/<lang>/day-NN.json`. It is the only input generation reads about a day. If a day file and any other file disagree, the day file wins. Global rules live in `content/v2/spec/rules.json`. `00-decisions.md` still explains *why*; the day file says *what* for that day.

It replaces `content/v2/plan/<lang>.days.json` and `content/v2/plan/<lang>.core-items.json`. Those two files disagreed with each other (for example day 8 had `page_plan` with numbers 0–100 in one file and 0–20 in the other). After the migration they are deleted, so there is nothing left to disagree with.

## What a day file holds

| Field | Meaning | Who uses it |
|---|---|---|
| `day`, `week`, `phase`, `kind` | `lesson`, `story` (weekly story) or `test` | everything |
| `title {tl, ar}`, `situation {eg, tl}`, `example_tl`, `can_do[]` | what the learner gets from the day | brief, path screen |
| `grammar` | `null`, or `{id, rule_eg, layout, pattern_ids}`. Set only when the day has a pattern item and the rule is new. | outline, pattern page, questions |
| `pages` | the page list, decided here: `story`, `vocab_flow`, then `pattern` only when `grammar` is set. Story days: `story`; test: `test`. | outline (may not add or remove pages) |
| `items[]` | the core items, written once: `id`, `kind` (`word`, `phrase`, `verb`, `pattern`, `set`), `tl`, `tl_f`, `eg`, `priority`, `image`, `uses`, `forms_tl`, `variant_group`, `values` / `set_type` / `ordered` / `teach_eg` (set), `examples_tl` (pattern)… | items job copies, never rewrites |
| `real_world` | authored phrases, or `null` (then the real_world job writes them) | flow, questions |
| `flow` | authored order of item ids and `rw:N`, or `null` (then code builds it) | vocab_flow |
| `recycle_ids` | items from earlier days to reuse in the story, questions (max 3) and micro. Never cards. | story, questions, micro |
| `micro_step` | `null` or `{series, step, of, previous, today}` | micro (tool skipped when null) |
| `story` | `cast`, `must_cover` (today's phrases, one per variant group, patterns), and for story days `outline`, `max_new_words` | story job |
| `questions.count` | core items (no patterns) + real-world + 2 per pattern, kept to 8–15 | questions planner |
| `prompt_notes` | per-job notes for this day only: `story`, `items`, `pages`, `questions`, `micro`, `real_world` | appended verbatim to that job's prompt |
| `tomorrow`, `source` | teaser, book pages | evening micro, writers |

## Prompts

Global prompt templates stay in code (one per job), so a fix to a job fixes every day. A day only adds `prompt_notes`, for traps that belong to that day (day 8: prices up to 20, numbers only from the set; day 39: hours are feminine). If the same note is needed on many days, it moves into the global prompt or into `rules.json`.

## The checker (`npm run lint:days`)

Runs in CI and before any generation. **Errors stop generation; warnings are listed.** Reference implementation: `scripts/lint_day_specs_reference.py`.

Errors:
- more than 14 items; an item id or `tl` introduced on two days;
- a number word before day 8; a `set` without values / teach_eg / value `ar`; word/verb `tl` that lumps several words;
- a pattern with no `grammar`, a `pattern` page with no `grammar`, or `grammar` without a `pattern` page;
- the same `grammar.id` on two days; the same micro series + step on two days;
- a recycle id that is unknown or not from an earlier day;
- a `flow` ref that is not today's item, a pattern in the flow, or `rw:N` out of range;
- a `must_cover` id that is not today's item.

Warnings:
- a word / phrase / verb with no authored image;
- a real-world `uses` that is not today's item; a flow that leaves out an item;
- an essential item not recycled in any of the next 3 lessons;
- a lesson with no `can_do`.

## Other languages

Each language has its own folder (`content/v2/spec/en-GB/`, `de-DE/`). Item ids and image keys are language-neutral (`word.euro`, `phrase.no_thanks`), so images are reused and only `tl`, `tl_f`, `forms_tl`, `values` and `examples_tl` are rewritten. Situation, `can_do` and image prompts are copied and adjusted. Grammar, pages and day order may differ per language, because each language has its own day files. The checker runs per language.

## Editing rule

Fix a problem in the day file (or `rules.json`, or a global prompt), never in a generated lesson. A generated lesson is output: regenerate it after the spec changes.
