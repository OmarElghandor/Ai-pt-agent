'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  arDigits,
  LEVEL_LABEL,
  LibraryErrorCard,
  LibrarySkeletonRows,
  relativeTimeAr,
} from '@/components/v2/admin/libraryAdminUi';
import { FORMAT_LABEL_AR } from '@/lib/v2/library/formatBeats';
import type { LibraryFormat } from '@/lib/v2/library/types';

type Row = {
  slug: string;
  number: number | null;
  title_tl: string | null;
  title_ar: string | null;
  format?: string | null;
  target_level: number;
  status: string;
  stages: Record<string, { status: string; stale: boolean }>;
  updated_at: string | null;
  voices_missing?: string[];
  voices_status?: 'all_set' | 'missing';
  simple_status?: 'draft' | 'has_lesson' | 'published';
};

type ImportSummary = {
  briefs_created: number;
  briefs_updated: number;
  briefs_skipped: { slug: string; reason: string }[];
  briefs_unchanged: number;
  episodes_created: number;
};

const STATUS_AR: Record<string, string> = {
  draft: 'مسودة',
  has_lesson: 'فيه درس',
  published: 'منشور',
};

function formatLabel(format: string | null | undefined): string {
  if (!format) return '—';
  return FORMAT_LABEL_AR[format as LibraryFormat] ?? format;
}

function deriveStatus(row: Row): string {
  if (row.simple_status) return STATUS_AR[row.simple_status] ?? row.simple_status;
  if (row.status === 'published') return STATUS_AR.published;
  if (row.stages?.script?.status === 'ready') return STATUS_AR.has_lesson;
  return STATUS_AR.draft;
}

function voicesCell(row: Row): string {
  const n = row.voices_missing?.length ?? 0;
  if (row.voices_status === 'all_set' || n === 0) return '✓';
  return `ناقص ${arDigits(n)}`;
}

export default function LibraryAdminListPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importNote, setImportNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/v2/admin/library/episodes');
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || `list ${res.status}`);
      }
      const json = (await res.json()) as { episodes?: Row[] };
      setRows(json.episodes ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runImport() {
    setImporting(true);
    setImportNote(null);
    setError(null);
    try {
      const res = await fetch('/api/v2/admin/library/import', { method: 'POST' });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || `import ${res.status}`);
      }
      const summary = (await res.json()) as ImportSummary;
      setImportNote(
        `اتعمل ${arDigits(summary.briefs_created)} · اتساب ${arDigits(summary.briefs_unchanged + summary.briefs_skipped.length)} · حلقات جديدة ${arDigits(summary.episodes_created)}`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-v2-ink">المكتبة</h1>
        <button
          type="button"
          onClick={() => void runImport()}
          disabled={importing}
          className="rounded-v2-chip bg-v2-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {importing ? 'بيستورد…' : 'استورد من الملفات'}
        </button>
      </div>

      {importNote ? (
        <p className="text-sm text-v2-ink-muted">{importNote}</p>
      ) : null}
      {error ? <LibraryErrorCard message={error} /> : null}

      {!rows ? (
        <LibrarySkeletonRows />
      ) : rows.length === 0 ? (
        <p className="text-sm text-v2-ink-muted">مفيش حلقات. اضغط استورد من الملفات.</p>
      ) : (
        <div className="overflow-x-auto rounded-v2-row border border-v2-line">
          <table className="w-full min-w-[640px] text-start text-sm">
            <thead className="bg-v2-paper-deep/40 text-v2-ink-muted">
              <tr>
                <th className="px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">العنوان</th>
                <th className="px-3 py-2 font-medium">الفورمات</th>
                <th className="px-3 py-2 font-medium">المستوى</th>
                <th className="px-3 py-2 font-medium">الحالة</th>
                <th className="px-3 py-2 font-medium">الأصوات</th>
                <th className="px-3 py-2 font-medium">آخر توليد</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.slug}
                  className="cursor-pointer border-t border-v2-line hover:bg-v2-primary-tint/40"
                  onClick={() => router.push(`/v2-admin/library/${row.slug}`)}
                >
                  <td className="px-3 py-2 tabular-nums text-v2-ink-muted">
                    {row.number != null ? arDigits(row.number) : '—'}
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      href={`/v2-admin/library/${row.slug}`}
                      className="font-medium text-v2-ink hover:text-v2-primary"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {row.title_ar || row.slug}
                    </Link>
                    {row.title_tl ? (
                      <div className="text-xs text-v2-ink-muted" dir="ltr">
                        {row.title_tl}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-v2-ink-muted">
                    {formatLabel(row.format)}
                  </td>
                  <td className="px-3 py-2 text-v2-ink-muted">
                    {LEVEL_LABEL[row.target_level] ?? arDigits(row.target_level)}
                  </td>
                  <td className="px-3 py-2">{deriveStatus(row)}</td>
                  <td className="px-3 py-2">{voicesCell(row)}</td>
                  <td className="px-3 py-2 text-v2-ink-muted">
                    {relativeTimeAr(row.updated_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
