import type { ImageSpec } from '@/lib/v2/generation/images/templates';
import type { JobView } from '@/lib/v2/generation/lesson/graph';
import {
  finishJobFailed,
  finishJobSkipped,
  finishJobSuccess,
  markJobStarted,
} from '@/lib/v2/generation/lesson/jobs/persist';
import {
  generateContentImage,
  getImageByKey,
  loadLessonAndStoryForImages,
  runImageSpecs,
  resolveImageScene,
  specFromAuthoredScene,
  specWithoutKey,
  type ImageJobInput,
} from '@/lib/v2/images';
import { numberCardDigit } from '@/lib/v2/images/numberCard';
import { resolveLockSkip } from '@/lib/v2/images/lockSkip';
import { qualityForImageType } from '@/lib/v2/images/qualityTiers';
import { V2ImageModel } from '@/lib/v2/mongo/models';

function usedByFor(
  lesson: { target_lang: string; day: number; version: number } | null,
  story: { id: string; version: number } | null,
  manifestSource: string,
): string[] {
  const out: string[] = [];
  if (manifestSource === 'story_scene' && story) {
    out.push(`story:${story.id}.v${story.version}`);
  }
  if (lesson) {
    out.push(
      `lesson:${lesson.target_lang}.day-${String(lesson.day).padStart(2, '0')}.v${lesson.version}`,
    );
  }
  return out;
}

/** Soft job: write specs onto v2_images; never fails the day. */
export async function processImageSpecsJob(job: JobView): Promise<void> {
  await markJobStarted(job.id);
  try {
    const input = (job.input ?? {}) as { keys?: string[]; force?: boolean };
    const { lesson, story } = await loadLessonAndStoryForImages(job.day);
    if (!lesson && !story) {
      await finishJobSkipped({
        jobId: job.id,
        reason: 'no lesson/story',
        output: { skipped: true },
      });
      return;
    }
    const pack = lesson?.pack ?? ({ items: [], pages: [], lesson: {} } as never);
    const keys = input.keys?.length ? input.keys : undefined;
    const result = await runImageSpecs({
      day: job.day,
      pack,
      story,
      keys,
      force: Boolean(input.force),
    });

    const Model = V2ImageModel();
    for (const spec of result.specs) {
      await Model.updateOne(
        { key: spec.key },
        {
          $set: {
            spec: specWithoutKey(spec),
            type: spec.type,
            kind: 'content',
          },
          $setOnInsert: {
            key: spec.key,
            status: 'queued',
            cost_usd: 0,
            version: 1,
            used_by: [],
          },
        },
        { upsert: true },
      );
    }

    await finishJobSuccess({
      jobId: job.id,
      output: {
        from_model: result.fromModel,
        keys: result.specs.map((s) => s.key),
        theme_line: result.visual_brief.theme_line,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Soft: dependents still run with stored/default specs.
    await finishJobSkipped({
      jobId: job.id,
      reason: message,
      output: { error: message },
    });
  }
}

/** One content image for a manifest key. */
export async function processImageJob(job: JobView): Promise<void> {
  await markJobStarted(job.id);
  try {
    const input = (job.input ?? {}) as Partial<ImageJobInput> & {
      source?: string;
      deck_id?: string;
      quality?: 'low' | 'medium' | 'high';
      model?: string;
      scope?: string;
    };
    const key = input.key;
    if (!key) {
      await finishJobFailed(job.id, 'image job missing key');
      return;
    }
    const force = Boolean(input.force);

    // Custom-deck / work-deck sentences / micro / library: no lesson manifest; use stored spec.
    if (
      input.source === 'custom_deck' ||
      input.source === 'work_deck_sentences' ||
      input.source === 'levels_scenes' ||
      input.source === 'micro' ||
      input.source === 'micro_icon' ||
      input.source === 'library'
    ) {
      const source = input.source;
      const existing = await getImageByKey(key);
      let spec = (existing?.spec as ImageSpec | undefined) ?? undefined;
      if (!spec) {
        spec = {
          type: 'object',
          subject: key.replace(
            /^(word\.|icon\.|library\.|sentence\.|scene\.)/,
            '',
          ),
          characters: [],
          must_avoid: ['text', 'letters', 'numbers'],
        };
      }
      spec = { ...spec, characters: [] };
      const librarySlug =
        typeof (input as { library_slug?: string }).library_slug === 'string'
          ? (input as { library_slug?: string }).library_slug
          : job.lesson_id?.startsWith('library.')
            ? job.lesson_id.slice('library.'.length)
            : undefined;
      const levelsScope =
        typeof input.scope === 'string' ? input.scope : undefined;
      const usedBy = [
        ...(input.deck_id && source === 'work_deck_sentences'
          ? [`official:${input.deck_id}`]
          : []),
        ...(input.deck_id &&
        source !== 'work_deck_sentences' &&
        source !== 'levels_scenes'
          ? [`deck:${input.deck_id}`]
          : []),
        ...(source === 'levels_scenes'
          ? [`levels:${levelsScope ?? 'all'}`]
          : []),
        ...(source === 'micro' || source === 'micro_icon'
          ? [`micro:${job.lesson_id?.replace(/^micro\./, '') ?? 'series'}`]
          : []),
        ...(source === 'library' && librarySlug
          ? [`library:${librarySlug}`]
          : []),
      ];
      const ratio: '1:1' | '4:3' | '16:9' =
        source === 'micro'
          ? '4:3'
          : source === 'library' && input.aspect === '16:9'
            ? '16:9'
            : '1:1';
      const quality =
        input.quality ??
        (source === 'micro' ||
        source === 'work_deck_sentences' ||
        source === 'levels_scenes'
          ? 'medium'
          : qualityForImageType(spec.type));
      const inputOverride =
        typeof (input as { prompt_override?: string }).prompt_override ===
        'string'
          ? (input as { prompt_override?: string }).prompt_override!.trim()
          : '';
      // Force regen (incl. work-deck sentences): ignore stale prompt_override.
      const scenePrompt =
        force
          ? inputOverride || undefined
          : existing?.prompt_override?.trim() || inputOverride || undefined;
      let result = await generateContentImage({
        key,
        spec,
        usedBy,
        force: source === 'library' ? true : force,
        quality,
        model: input.model,
        ratio: ratio === '16:9' ? '16:9' : ratio,
        scenePrompt,
        promptSource: scenePrompt ? 'override' : undefined,
        levelCard: source === 'levels_scenes',
      });
      if (result.skipped) {
        const resolved = await resolveLockSkip({
          key,
          jobId: job.id,
          skipped: result,
        });
        if (resolved.action === 'requeue') {
          console.info(
            `[v2-gen:image] requeue key=${key} delay=${resolved.delayMs}ms (lock)`,
          );
          return;
        }
        if (resolved.action === 'reuse') {
          result = resolved.result;
        } else {
          const reason = result.reason ?? result.doc.reason ?? 'lock skip';
          console.info(
            `[v2-gen:image] skip key=${key} status=${result.doc.status} reason=${reason}`,
          );
          await finishJobSkipped({
            jobId: job.id,
            reason: result.reason ?? 'lock skip',
            output: {
              key,
              status: result.doc.status,
              reason,
              skipped: true,
              source,
            },
          });
          return;
        }
      }
      const status = result.doc.status;
      if (status === 'blocked' || status === 'failed') {
        const reason = result.reason ?? result.doc.reason ?? status;
        console.info(
          `[v2-gen:image] skip key=${key} status=${status} reason=${reason}`,
        );
        await finishJobSkipped({
          jobId: job.id,
          reason,
          output: {
            key,
            status,
            reason,
            skipped: false,
            source,
          },
        });
        return;
      }
      if (input.deck_id) {
        try {
          const { refreshDeckImagesStatus } = await import(
            '@/lib/v2/decks/images'
          );
          await refreshDeckImagesStatus(input.deck_id);
        } catch {
          // best-effort status refresh
        }
      }
      if (
        source === 'library' &&
        librarySlug &&
        status === 'ready' &&
        result.doc.url
      ) {
        try {
          const { syncEpisodeImageUrls } = await import(
            '@/lib/v2/library/images'
          );
          await syncEpisodeImageUrls(librarySlug, [
            { key, url: String(result.doc.url) },
          ]);
        } catch {
          // best-effort denormalize onto episode.images
        }
      }
      console.info(
        `[v2-gen:image] done key=${key} status=${status} url=${result.doc.url ? 'yes' : 'no'}${
          result.reason ? ` reason=${result.reason}` : ''
        }`,
      );
      await finishJobSuccess({
        jobId: job.id,
        output: {
          key,
          status,
          url: result.doc.url ?? null,
          cost_usd: result.doc.cost_usd ?? null,
          skipped: false,
          reason: result.reason ?? null,
          source,
        },
      });
      return;
    }

    const { lesson, story } = await loadLessonAndStoryForImages(job.day);
    const manifestSource = input.manifest_source ?? 'word';

    const resolved = await resolveImageScene({
      day: job.day,
      key,
      itemId: input.item_id ?? undefined,
      targetLang: story?.target_lang ?? job.target_lang,
      force,
    });

    let spec: ImageSpec | undefined;
    let scenePrompt: string | undefined;
    let promptSource = resolved.source;

    if (resolved.skipSpecs && resolved.scenePrompt) {
      scenePrompt = resolved.scenePrompt;
      spec = specFromAuthoredScene({
        scenePrompt: resolved.scenePrompt,
        characters: resolved.characters,
        ratio: resolved.ratio,
        kind: resolved.kind,
        theme: resolved.theme,
        digit: numberCardDigit(key),
      });
      promptSource = resolved.source;
    } else {
      const existing = await getImageByKey(key);
      if (existing?.spec) {
        spec = existing.spec as ImageSpec;
        promptSource =
          (existing.prompt_source as typeof promptSource) ?? 'generated';
        // Force: never re-apply a stale override when specs are regenerated.
        if (!force && existing.prompt_override?.trim()) {
          scenePrompt = existing.prompt_override;
          promptSource = 'override';
        }
      }
    }

    if (!spec) {
      const pack =
        lesson?.pack ?? ({ items: [], pages: [], lesson: {} } as never);
      const specs = await runImageSpecs({
        day: job.day,
        pack,
        story,
        keys: [key],
      });
      const got = specs.byKey.get(key);
      if (got) {
        spec = specWithoutKey(got);
        promptSource = 'generated';
      }
    }

    if (!spec) {
      if (manifestSource === 'story_scene' && story) {
        spec = {
          type: 'scene',
          subject: `conversation in ${story.setting}`,
          characters: [
            'yassin',
            story.cast.find((c) => c.role === 'character')?.id ?? 'ines',
          ],
          setting: story.setting,
          intent: `two people mid-conversation in ${story.setting}`,
        };
      } else {
        const item = lesson?.pack.items?.find(
          (i) => i.id === (input.item_id ?? key),
        );
        spec = {
          type: item?.type === 'phrase' ? 'scene' : 'object',
          subject:
            item && 'tl' in item && typeof item.tl === 'string'
              ? item.tl
              : key,
          must_avoid: ['text', 'letters', 'numbers'],
        };
      }
      promptSource = 'generated';
    }

    const usedBy = usedByFor(
      lesson
        ? {
            target_lang: lesson.target_lang,
            day: lesson.day,
            version: lesson.version,
          }
        : null,
      story ? { id: story.id, version: story.version } : null,
      manifestSource,
    );

    let result = await generateContentImage({
      key,
      spec,
      usedBy,
      force,
      model: input.model,
      quality: input.quality ?? qualityForImageType(spec.type),
      scenePrompt,
      promptSource,
      ratio: resolved.ratio ?? input.aspect ?? undefined,
    });

    if (result.skipped) {
      const resolvedSkip = await resolveLockSkip({
        key,
        jobId: job.id,
        skipped: result,
      });
      if (resolvedSkip.action === 'requeue') {
        console.info(
          `[v2-gen:image] requeue key=${key} delay=${resolvedSkip.delayMs}ms (lock)`,
        );
        return;
      }
      if (resolvedSkip.action === 'reuse') {
        result = resolvedSkip.result;
      } else {
        const reason = result.reason ?? result.doc.reason ?? 'lock skip';
        console.info(
          `[v2-gen:image] skip key=${key} status=${result.doc.status} reason=${reason}`,
        );
        await finishJobSkipped({
          jobId: job.id,
          reason: result.reason ?? 'lock skip',
          output: {
            key,
            status: result.doc.status,
            reason,
            skipped: true,
          },
        });
        return;
      }
    }

    const status = result.doc.status;
    if (status === 'blocked' || status === 'failed') {
      const reason = result.reason ?? result.doc.reason ?? status;
      console.info(
        `[v2-gen:image] skip key=${key} status=${status} reason=${reason}`,
      );
      await finishJobSkipped({
        jobId: job.id,
        reason,
        output: {
          key,
          status,
          reason,
          skipped: false,
        },
      });
      return;
    }

    console.info(
      `[v2-gen:image] done key=${key} status=${status} url=${result.doc.url ? 'yes' : 'no'}${
        result.reason ? ` reason=${result.reason}` : ''
      }`,
    );
    await finishJobSuccess({
      jobId: job.id,
      output: {
        key,
        status,
        url: result.doc.url ?? null,
        cost_usd: result.doc.cost_usd ?? null,
        skipped: false,
        reason: result.reason ?? null,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[v2-gen:image] failed key=${(job.input as ImageJobInput | null)?.key ?? '?'} err=${message}`);
    await finishJobFailed(job.id, message);
  }
}
