import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2LibraryProgressModel } from '@/lib/v2/mongo/libraryModels';
import { LIBRARY_LANG } from './types';

export type ProgressRow = {
  episode_id: string;
  last_line: number;
  finished_at: string | null;
  times_finished: number;
  saved_word_count: number;
  updated_at: string | null;
};

export async function listProgressForUser(
  userId: string,
  lang = LIBRARY_LANG,
): Promise<ProgressRow[]> {
  if (!mongoConfigured()) return [];
  await connectMongo();
  const docs = await V2LibraryProgressModel()
    .find({ user_id: userId, target_lang: lang })
    .lean();
  return docs.map((d) => ({
    episode_id: d.episode_id,
    last_line: d.last_line ?? 0,
    finished_at: d.finished_at ? new Date(d.finished_at).toISOString() : null,
    times_finished: d.times_finished ?? 0,
    saved_word_count: d.saved_word_count ?? 0,
    updated_at: (d as { updatedAt?: Date }).updatedAt
      ? new Date((d as { updatedAt: Date }).updatedAt).toISOString()
      : null,
  }));
}

export async function upsertProgress(
  userId: string,
  episodeId: string,
  patch: { last_line?: number; finished?: boolean },
  lang = LIBRARY_LANG,
): Promise<ProgressRow> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const existing = await V2LibraryProgressModel().findOne({
    user_id: userId,
    episode_id: episodeId,
  });
  const last_line = patch.last_line ?? existing?.last_line ?? 0;
  let times_finished = existing?.times_finished ?? 0;
  let finished_at = existing?.finished_at ?? null;
  if (patch.finished) {
    times_finished += 1;
    finished_at = new Date();
  }
  const doc = await V2LibraryProgressModel().findOneAndUpdate(
    { user_id: userId, episode_id: episodeId },
    {
      $set: {
        user_id: userId,
        episode_id: episodeId,
        target_lang: lang,
        last_line,
        finished_at,
        times_finished,
        saved_word_count: existing?.saved_word_count ?? 0,
      },
    },
    { upsert: true, new: true },
  );
  return {
    episode_id: doc.episode_id,
    last_line: doc.last_line ?? 0,
    finished_at: doc.finished_at
      ? new Date(doc.finished_at).toISOString()
      : null,
    times_finished: doc.times_finished ?? 0,
    saved_word_count: doc.saved_word_count ?? 0,
    updated_at: (doc as { updatedAt?: Date }).updatedAt
      ? new Date((doc as { updatedAt: Date }).updatedAt).toISOString()
      : null,
  };
}
