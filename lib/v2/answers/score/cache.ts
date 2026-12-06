/**
 * Scorer result cache (beat_id + pack_version + normalised answer).
 */
import { V2ScoreCacheModel } from '@/lib/v2/mongo/models';
import { mongoConfigured } from '@/lib/mongo';
import { normalizeSpoken, normalizeTypedExact } from './normalizeSpoken';
import type { ScoreError, ScoreInputMode, ScorePath, ScoreResult } from './types';

export type ScoreCacheKey = {
  beat_id: string;
  pack_version: string;
  transcript: string;
  input_mode: ScoreInputMode;
};

export function normalizeForScoreCache(
  transcript: string,
  inputMode: ScoreInputMode,
): string {
  return inputMode === 'spoken'
    ? normalizeSpoken(transcript)
    : normalizeTypedExact(transcript);
}

export async function readScoreCache(
  key: ScoreCacheKey,
): Promise<ScoreResult | null> {
  if (!mongoConfigured()) return null;
  try {
    const norm = normalizeForScoreCache(key.transcript, key.input_mode);
    if (!norm) return null;
    const doc = await V2ScoreCacheModel()
      .findOne({
        beat_id: key.beat_id,
        pack_version: key.pack_version,
        norm_answer: norm,
        input_mode: key.input_mode,
      })
      .lean();
    if (!doc) return null;
    return {
      band: doc.band as ScoreResult['band'],
      score: doc.score ?? undefined,
      errors: (doc.score_errors as ScoreError[]) ?? [],
      corrected_tl: doc.corrected_tl ?? undefined,
      feedback_eg: doc.feedback_eg ?? undefined,
      called_model: false,
      not_attempt: doc.band === 'unclear',
      path: 'cache' as ScorePath,
    };
  } catch {
    return null;
  }
}

export async function writeScoreCache(
  key: ScoreCacheKey,
  result: ScoreResult,
  storedPath: ScorePath,
): Promise<void> {
  if (!mongoConfigured()) return;
  if (result.not_attempt && result.band === 'unclear') return;
  try {
    const norm = normalizeForScoreCache(key.transcript, key.input_mode);
    if (!norm) return;
    await V2ScoreCacheModel().findOneAndUpdate(
      {
        beat_id: key.beat_id,
        pack_version: key.pack_version,
        norm_answer: norm,
        input_mode: key.input_mode,
      },
      {
        $set: {
          band: result.band,
          score: result.score,
          score_errors: result.errors,
          corrected_tl: result.corrected_tl,
          feedback_eg: result.feedback_eg,
          path: storedPath,
        },
      },
      { upsert: true },
    );
  } catch {
    // cache is best-effort
  }
}
