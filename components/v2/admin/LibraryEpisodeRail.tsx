'use client';

import { arDigits, LEVEL_LABEL } from '@/components/v2/admin/libraryAdminUi';

type CastMember = {
  voice_key?: string;
  role?: string;
  role_eg?: string;
  learner?: boolean;
  accent?: string;
  name?: string;
};

type Warning = {
  kind?: string;
  message?: string;
  line?: number;
  code?: string;
};

type Audit = {
  action?: string;
  by?: string | null;
  at?: string | Date;
};

type JobLite = {
  id: string;
  kind: string;
  status: string;
  error?: string | null;
};

export type EpisodeRailData = {
  cast: CastMember[];
  voicesMissing: string[];
  targetLevel: number;
  measuredLevel: number | null;
  lineCount: number;
  durationSec: number | null;
  audioChars: number | null;
  costs: {
    text_usd?: number;
    audio_usd?: number;
    image_usd?: number;
    total_usd?: number;
  };
  warnings: Warning[];
  jobs: JobLite[];
  audit: Audit[];
  onJumpLine?: (line: number) => void;
  onRetryJob?: (id: string) => void;
};

function initial(c: CastMember): string {
  const name = c.name || c.role_eg || c.role || c.voice_key || '?';
  return name.slice(0, 1).toUpperCase();
}

function groupWarnings(warnings: Warning[]) {
  const groups: Record<string, Warning[]> = {
    script: [],
    moments: [],
    'human-speech': [],
    level: [],
    other: [],
  };
  for (const w of warnings) {
    const k = String(w.kind ?? w.code ?? 'other').toLowerCase();
    if (k.includes('moment')) groups.moments.push(w);
    else if (k.includes('level')) groups.level.push(w);
    else if (k.includes('human') || k.includes('speech')) groups['human-speech'].push(w);
    else if (k.includes('script') || typeof w.line === 'number') groups.script.push(w);
    else groups.other.push(w);
  }
  return groups;
}

const GROUP_LABEL: Record<string, string> = {
  script: 'السكريبت',
  moments: 'اللحظات',
  'human-speech': 'كلام بشري',
  level: 'المستوى',
  other: 'تاني',
};

export default function LibraryEpisodeRail({ data }: { data: EpisodeRailData }) {
  const missing = new Set(data.voicesMissing);
  const groups = groupWarnings(data.warnings);
  const audit = data.audit.slice(-10).reverse();

  return (
    <aside className="space-y-4 text-sm">
      <section className="rounded-v2-card border border-v2-line bg-v2-card p-3 shadow-v2-soft">
        <h3 className="mb-2 font-medium text-v2-ink">الشخصيات</h3>
        <ul className="space-y-2">
          {data.cast.length === 0 ? (
            <li className="text-v2-ink-muted">مفيش cast لسه</li>
          ) : (
            data.cast.map((c, i) => {
              const key = c.voice_key ?? '';
              const accent = c.accent || 'var(--color-v2-cast-a)';
              return (
                <li key={`${key}-${i}`} className="flex items-center gap-2">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                    style={{ background: accent }}
                  >
                    {initial(c)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-v2-ink">
                      {c.name || c.role_eg || c.role || key || '—'}
                    </div>
                    <div className="truncate text-xs text-v2-ink-muted" dir="ltr">
                      {key || '—'}
                      {c.learner ? ' · متعلم' : ''}
                    </div>
                  </div>
                  <span
                    className={
                      missing.has(key) || !key
                        ? 'text-v2-attention'
                        : 'text-[var(--color-v2-success-text)]'
                    }
                  >
                    {missing.has(key) || !key ? 'ناقص' : '✓'}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      </section>

      <section className="rounded-v2-card border border-v2-line bg-v2-card p-3 shadow-v2-soft">
        <h3 className="mb-2 font-medium text-v2-ink">أرقام</h3>
        <dl className="space-y-1 text-v2-ink-muted">
          <div className="flex justify-between gap-2">
            <dt>المستهدف</dt>
            <dd className="text-v2-ink">{LEVEL_LABEL[data.targetLevel]}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>المقاس</dt>
            <dd className="text-v2-ink">
              {data.measuredLevel != null
                ? LEVEL_LABEL[data.measuredLevel]
                : '—'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>سطور</dt>
            <dd className="text-v2-ink">{arDigits(data.lineCount)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>المدة</dt>
            <dd className="text-v2-ink">
              {data.durationSec != null
                ? `${arDigits(Math.round(data.durationSec / 60))} د`
                : '—'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>حروف الصوت</dt>
            <dd className="text-v2-ink" dir="ltr">
              {data.audioChars != null ? data.audioChars.toLocaleString() : '—'}
            </dd>
          </div>
          <div className="border-t border-v2-line pt-1">
            <div className="flex justify-between gap-2">
              <dt>نص</dt>
              <dd dir="ltr">${(data.costs.text_usd ?? 0).toFixed(2)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>صوت</dt>
              <dd dir="ltr">${(data.costs.audio_usd ?? 0).toFixed(2)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>صور</dt>
              <dd dir="ltr">${(data.costs.image_usd ?? 0).toFixed(2)}</dd>
            </div>
          </div>
        </dl>
      </section>

      <section className="rounded-v2-card border border-v2-line bg-v2-card p-3 shadow-v2-soft">
        <h3 className="mb-2 font-medium text-v2-ink">التحذيرات</h3>
        {data.warnings.length === 0 ? (
          <p className="text-v2-ink-muted">مفيش</p>
        ) : (
          <div className="space-y-2">
            {Object.entries(groups).map(([g, list]) =>
              list.length === 0 ? null : (
                <div key={g}>
                  <div className="text-xs text-v2-attention">{GROUP_LABEL[g]}</div>
                  <ul className="mt-1 space-y-1">
                    {list.map((w, i) => (
                      <li key={i}>
                        {typeof w.line === 'number' && data.onJumpLine ? (
                          <button
                            type="button"
                            className="text-start text-v2-ink underline"
                            onClick={() => data.onJumpLine?.(w.line!)}
                          >
                            سطر {arDigits(w.line + 1)}: {w.message ?? w.code ?? '—'}
                          </button>
                        ) : (
                          <span className="text-v2-ink">
                            {w.message ?? w.code ?? 'تحذير'}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ),
            )}
          </div>
        )}
      </section>

      <section className="rounded-v2-card border border-v2-line bg-v2-card p-3 shadow-v2-soft">
        <h3 className="mb-2 font-medium text-v2-ink">الشغل الجاري</h3>
        {data.jobs.length === 0 ? (
          <p className="text-v2-ink-muted">مفيش</p>
        ) : (
          <ul className="space-y-2">
            {data.jobs.map((j) => (
              <li key={j.id} className="rounded-v2-row border border-v2-line px-2 py-1.5">
                <div className="flex justify-between gap-2">
                  <span dir="ltr" className="font-[family-name:var(--font-v2-target)] text-xs">
                    {j.kind}
                  </span>
                  <span
                    className={
                      j.status === 'failed'
                        ? 'text-[var(--color-v2-danger)]'
                        : 'text-v2-primary'
                    }
                  >
                    {j.status}
                  </span>
                </div>
                {j.error ? (
                  <p className="mt-1 text-xs text-v2-ink-muted">{j.error}</p>
                ) : null}
                {j.status === 'failed' && data.onRetryJob ? (
                  <button
                    type="button"
                    className="mt-1 text-xs text-v2-primary underline"
                    onClick={() => data.onRetryJob?.(j.id)}
                  >
                    حاول تاني
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-v2-card border border-v2-line bg-v2-card p-3 shadow-v2-soft">
        <h3 className="mb-2 font-medium text-v2-ink">السجل</h3>
        {audit.length === 0 ? (
          <p className="text-v2-ink-muted">مفيش</p>
        ) : (
          <ul className="space-y-1.5 text-xs text-v2-ink-muted">
            {audit.map((a, i) => (
              <li key={i}>
                <span className="text-v2-ink">{a.action ?? '—'}</span>
                {a.by ? ` · ${a.by}` : ''}
                {a.at
                  ? ` · ${new Date(a.at).toLocaleString('ar-EG', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}`
                  : ''}
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
