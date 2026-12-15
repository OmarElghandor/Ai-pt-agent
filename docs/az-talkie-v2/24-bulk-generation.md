# Bulk lesson generation (lessons + images, one queue)

Status: decided 2026-12-15 (Omar). Implementation: Cursor. Where this doc disagrees with `15-admin-dashboard.md` §3.4 / §6 or with `00` §10 "images are never part of a lesson run", **this doc wins** for bulk runs.

## 1. What Omar asked for

- Select many days and generate them in one go: text **and** images.
- Everything runs through a **queue**. No day waits for another day; each day runs on its own.
- A failed step stops **only the steps that need its output**. Everything else keeps going.
- Every failed or blocked step shows in the admin UI with its reason.

## 2. What exists today and why it isn't enough

Found in the repo on 2026-12-15:

- `v2_jobs` with a job graph per day (`depends_on`), lease-based claim (10 min), `reclaimExpiredLeases`. Good base; keep it.
- `prepare/range.ts` runs a range: progress lives in an **in-memory Map** (lost when the function ends or runs on another instance), each worker **waits up to 25 minutes per day** inside one request (Vercel stops functions at 300 s), max concurrency 4, and images are excluded.
- `claimReadyJobs` only claims jobs whose deps are `done`. When a dep **fails**, its dependents stay `queued` forever: nobody marks them blocked, the UI shows them as waiting, and they keep sitting in the oldest-queued claim window, which can **starve other days' jobs**. This is the "one lesson locks another" bug.
- Drains run in `after()` with a 280 s deadline checked only between steps, and when a drain stops nothing starts the next one (same failure as the A1 images run on 2026-12-11).

## 3. Batch

- New collection `v2_batches` (persisted, never in memory): `id`, `target_lang`, `days[]`, `include_images` (default true), `status` (running · paused · cancelled · done), `created_by`, `created_at`, cost so far, and per-day counts derived from `v2_jobs` (never stored twice).
- Starting a batch:
  1. runs `lint:days` on each selected day; a day with lint errors is **not queued** and shows its lint errors in the batch; the others continue;
  2. shows the estimate (text per day + images that will really be generated, after reuse);
  3. enqueues each day's whole graph at once, tagged with `batch_id`.
- One active run per day still holds: a day already running is joined, not duplicated.
- Pause stops claiming new jobs of the batch (running ones finish). Resume continues. Cancel marks queued jobs cancelled; finished work is kept.

## 4. The graph per day

Text stages as today: items → story → outline → pages → questions → real_world → micro / daily_use → critic → continuity → lang_check → assemble.

Image stages are added to the same day graph when `include_images`:

- `image_specs` (the lesson's visual brief + shot plan) after `assemble`;
- one `image_item` job per manifest key that is not already `ready` (ready keys are reused at queue time, cost 0); story scene image after `story`;
- card-set values (`present: "cards"`) use their authored prompts, no spec call needed.

### 4.1 Hard and soft dependencies

Every edge is **hard** or **soft**:

| Step | If it fails |
|---|---|
| items | hard for everything after it (the day is blocked) |
| story | soft: the day continues without a story (`00` §4) |
| outline | hard for pages, questions, assemble |
| one page | soft for assemble: the page is dropped, the day is flagged |
| questions | soft: template fallback (`00` §7) |
| real_world, micro, daily_use, critic, continuity, lang_check | soft |
| assemble | hard for image_specs and publish |
| image_specs | hard for that lesson's image_item jobs only |
| one image_item | affects nothing else; the lesson stays publishable with a placeholder |

- A job is **ready** when every hard dep is `done` and every soft dep is `done`, `skipped` or `failed`.
- When a job fails, each job that depends on it **hard** becomes `blocked` with `blocked_by` (the failed job) — directly and transitively. Blocked jobs are never claimed.
- Retrying a failed job puts it back to `queued` and its blocked dependents back to `queued` (waiting on it).

### 4.2 Retries

- Transient errors retry automatically with backoff: rate limit (429), timeout, provider 5xx, network. A 429 is not counted as an attempt and goes back with `not_before` = now + 30 s.
- Max 2 attempts for other transient errors, then `failed`.
- Content errors (parse, validation, spec lint) fail at once. No automatic retry.

## 5. Scheduling (no day locks another)

- **Two pools**: text (`LESSON_GEN_CONCURRENCY`, start 4) and images (`LEVEL_IMAGES_CONCURRENCY`, start 5). Images never take text slots and the other way round.
- **Rolling pool**: as soon as one job finishes, the next ready job is claimed. Never "take N, wait for all N".
- **Fair order**: claim the oldest ready job **per day in round robin**, so ten pages of one day can't hold every slot while other days wait. Within a day, follow the graph.
- Claim only `status: queued` jobs whose deps are ready (§4.1). Blocked and waiting jobs are never in the claim window.
- **Cost cap**: when the daily/monthly cap is reached, no new job is claimed; running ones finish; the batch shows "وقف عند الحد" with the cap. Nothing is lost.

## 6. Running on Vercel (Hobby, 300 s)

- The drain is a route that works until a **240 s** deadline. The deadline is checked **before** claiming each job, and every model/image call has its own timeout so a job never runs past 300 s.
- When the drain ends and the batch still has ready or running work, it **starts the next drain itself** (one signed internal request), so a batch keeps moving with the tab closed.
- The admin page, while open, also kicks a drain every 30 s if no drain is alive (a `drain_heartbeat` with expiry prevents two drains for the same pool).
- Expired leases are reclaimed at the start of every drain. A job killed mid-way is retried, never left `running`.

### 6.1 Background on production (Omar, 2026-12-15)

A batch started from the production admin must finish with the tab closed, the laptop off, and no one watching.

- **Start returns at once.** "ولّد" creates the batch, enqueues the jobs, starts the first drain in `after()` and answers in under 2 s. Nothing in the request waits for generation.
- **Self-chaining is the main engine** (§6): every drain starts the next one before it ends, as long as the batch has queued or running work.
- **A safety net that doesn't depend on Vercel cron** (Hobby runs cron once a day): an external scheduler calls the signed drain route **every 5 minutes** (start with a free cron service or a GitHub Actions schedule; the route does nothing when there's no work and returns in < 1 s). If a chain ever breaks (deploy, crash, timeout), the batch continues within 5 minutes.
- **Deploys don't lose work:** a deploy kills running functions; their leases expire and the next drain retries those jobs.
- **The drain route** is protected by a secret header (`DRAIN_SECRET`), works only on production and preview with that secret, and never needs an admin session.
- **Visible state:** the batch view shows "آخر تشغيل من X ث" from the drain heartbeat. If no drain ran for 10 minutes while work is queued, the batch shows a warning in "محتاج منك" with a "كمّل دلوقتي" button.
- Test on production with a small batch (2 days, stub-free) after deploy: start it, close the tab, check after 15 minutes that both days moved on.

## 7. Admin UI

### 7.1 Batch view (الشغل → the batch, and on the lessons table)

- Top line: "ولّد الأيام ٨–٢٠ · ٥ خلصوا · ٣ شغالين · ٢ فيهم مشكلة · ١ مستني · $3.40". Pause / resume / cancel / "اعد الفاشل بس".
- One row per day with the stage chips in order: done (green) · running · waiting · failed (red) · blocked (grey with a lock) · skipped · images "x/y".
- A day row is **ready** when assemble is done (images may still run), **ready with warnings** when soft steps failed, **blocked** when a hard step failed.

### 7.2 The reason of every failure

Tapping a failed or blocked chip opens:

- the step, the attempt count, when it failed;
- the reason in one Egyptian line, from a fixed list of codes: `rate_limit`, `timeout`, `provider_error`, `parse_error` (the model's answer wasn't valid), `validation` (the rule that failed), `spec_lint` (the lint errors), `cost_cap`, `no_sheet` (image blocked: missing character sheet), `killed` (function stopped), `unknown`;
- for blocked: "مستني «outline» اللي فشلت" with a link to that step;
- the raw error and the raw model output in a collapsed box;
- actions: **"شغّل الخطوة دي تاني"** (requeues it and unblocks its dependents) and, for soft steps, **"كمّل من غيرها"** (marks it skipped).

### 7.3 "محتاج منك"

Every failed or blocked step of every batch shows there, grouped by day, with the reason line and the retry button.

## 8. Tests (stub model and stub image provider)

- Day A's outline fails: day A's pages/questions/assemble become blocked with `blocked_by`; day B finishes.
- A soft step fails (real_world): assemble still runs, the day is "ready with warnings".
- One page fails: assemble runs without it, the day is flagged.
- One image fails: the other images of the lesson and the lesson itself finish.
- 20 queued jobs of day A and 1 of day B: day B's job is claimed within the first round (round robin).
- A blocked job is never claimed; retrying the failed job unblocks it.
- The drain stops at 240 s and a new drain continues the batch; a job whose lease expired is retried.
- Text and image pools never exceed their env values; a 429 doesn't count as an attempt.
- A day with lint errors isn't queued; the other days run.
- Cancel keeps finished work; resume continues from where it stopped.
