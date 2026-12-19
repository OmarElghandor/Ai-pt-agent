export type PathDayStatus = 'published' | 'draft' | 'reviewed' | 'locked';

export type PathTileLearnerStatus =
  | 'locked'
  | 'scheduled'
  | 'available'
  | 'in_progress'
  | 'completed';

export type PathTileStatus = 'done' | 'current' | 'available' | 'locked' | 'bakra';

/**
 * Pure tile status: done only from learner_status completed.
 * Safe for client components — no Mongo / mongoose imports.
 * Practice / sessionStorage must never mark a day done.
 */
export function pathTileStatus(
  row: {
    learner_status: PathTileLearnerStatus;
    bakra?: boolean;
    href: string | null;
    status: PathDayStatus | string;
  },
  opts?: { isCurrent?: boolean },
): PathTileStatus {
  if (row.learner_status === 'completed') return 'done';
  if (row.bakra || row.learner_status === 'scheduled') return 'bakra';
  if (
    row.learner_status === 'locked' ||
    row.status === 'locked' ||
    !row.href
  ) {
    return 'locked';
  }
  if (opts?.isCurrent) return 'current';
  if (
    row.learner_status === 'available' ||
    row.learner_status === 'in_progress'
  ) {
    return 'available';
  }
  return 'locked';
}
