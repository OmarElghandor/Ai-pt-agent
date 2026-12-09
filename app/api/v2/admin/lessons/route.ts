import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { listDaySpecs } from '@/lib/v2/generation/lesson/daySpec';
import { loadPlan } from '@/lib/v2/generation/lesson/plan';
import {
  listLatestLessons,
  type SavedLesson,
} from '@/lib/v2/generation/lesson/save';
import { mongoConfigured } from '@/lib/mongo';

export const runtime = 'nodejs';

const MONGO_LIST_TIMEOUT_MS = 5_000;

async function listLessonsOrEmpty(targetLang: string): Promise<{
  lessons: SavedLesson[];
  mongoError?: string;
}> {
  if (!mongoConfigured()) {
    return { lessons: [], mongoError: 'MongoDB not configured' };
  }
  try {
    const lessons = await Promise.race([
      listLatestLessons(targetLang),
      new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new Error(`Mongo list timed out after ${MONGO_LIST_TIMEOUT_MS}ms`)),
          MONGO_LIST_TIMEOUT_MS,
        );
      }),
    ]);
    return { lessons };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[v2-admin lessons]', message);
    return { lessons: [], mongoError: message };
  }
}

export async function GET() {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;

  try {
    const specs = listDaySpecs('pt-PT');
    const plan = loadPlan();
    const { lessons, mongoError } = await listLessonsOrEmpty(plan.target_lang);
    const byDay = new Map(lessons.map((l) => [l.day, l]));

    const rows = specs.map((d) => {
      const lesson = byDay.get(d.day);
      const ready =
        d.kind === 'story' ||
        d.kind === 'test' ||
        d.items.length > 0;
      return {
        day: d.day,
        week: d.week,
        title_tl: d.title.tl,
        title_ar: d.title.ar,
        situation_eg: d.situation.eg,
        example_tl: d.example_tl,
        is_story: d.kind === 'story',
        can_generate: ready && d.pages.length > 0,
        status: lesson?.status ?? null,
        version: lesson?.version ?? null,
        flagged: lesson?.meta?.flagged ?? false,
        cost: lesson?.meta?.cost ?? null,
      };
    });

    return NextResponse.json({
      target_lang: plan.target_lang,
      days: rows,
      ...(mongoError ? { warning: mongoError } : {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[v2-admin lessons]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
