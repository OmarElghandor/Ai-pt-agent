'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BatchAdmin } from '@/components/v2/admin/BatchAdmin';
import { arDigits, useAdminShell } from '@/components/v2/admin/adminShellContext';
import type { DashboardSummary } from '@/lib/v2/admin/dashboardSummary';

function JobsInner() {
  const search = useSearchParams();
  const batch = search.get('batch');
  const job = search.get('job');
  const { applySummaryChrome } = useAdminShell();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/v2/admin/dashboard/summary');
        if (!res.ok) return;
        const data = (await res.json()) as DashboardSummary;
        if (cancelled) return;
        setSummary(data);
        applySummaryChrome(data);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applySummaryChrome]);

  return (
    <div className="mx-auto max-w-4xl space-y-8" dir="rtl">
      <div>
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-2xl">
          الشغل
        </h1>
        <p className="mt-1 text-sm text-v2-ink-muted">
          دفعات التوليد (نصوص + صور) · شغال دلوقتي:{' '}
          <strong>{arDigits(summary?.running_count ?? 0)}</strong>
        </p>
      </div>

      <BatchAdmin initialBatchId={batch} focusJobId={job} />

      {summary?.needs_you?.length ? (
        <section>
          <h2 className="font-[family-name:var(--font-v2-display-ar)] text-lg">
            محتاج منك
          </h2>
          <ul className="mt-2 space-y-2">
            {summary.needs_you.map((item) => (
              <li
                key={item.id}
                className="rounded-v2-row border border-v2-rule bg-v2-card px-3 py-2 text-sm"
              >
                <a href={item.href} className="text-v2-action">
                  {item.label}
                </a>
                <span className="mr-2 text-xs text-v2-ink-muted">
                  · {item.action_label}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function V2AdminJobsPage() {
  return (
    <Suspense fallback={<p dir="rtl">بيحمّل…</p>}>
      <JobsInner />
    </Suspense>
  );
}
