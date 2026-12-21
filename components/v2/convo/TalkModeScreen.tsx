'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { TRANSLATIONS } from '@a-z-talkie/shared';
import { Icon } from '@/components/v2/Icon';

const STORAGE_KEY = 'v2.talk.lastMode';
const TALK = TRANSLATIONS['ar-EG'].talk;

export type TalkMode = 'practice' | 'free' | 'session' | 'custom' | 'roleplay';

function readLastMode(): TalkMode | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (
      v === 'practice' ||
      v === 'free' ||
      v === 'session' ||
      v === 'custom' ||
      v === 'roleplay'
    ) {
      return v;
    }
    // Legacy keys from before §0
    if (v === 'learn') return 'roleplay';
  } catch {
    /* ignore */
  }
  return null;
}

function writeLastMode(mode: TalkMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

const MODES: Array<{
  id: TalkMode;
  href: string;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'practice',
    href: '/talk/practice',
    title: 'ممارسة',
    subtitle: 'تمرين على درس اليوم — قول واكتب مع نور',
  },
  {
    id: 'free',
    href: '/talk/chat',
    title: 'كلام حر',
    subtitle: 'دردشة مع نور — اسأل واشرح، من غير درس',
  },
  {
    id: 'session',
    href: '/talk/session',
    title: TALK.session,
    subtitle: TALK.sessionHint,
  },
  {
    id: 'custom',
    href: '/talk/custom',
    title: 'دروس مخصصة',
    subtitle: 'موضوع من البنك أو اكتب علّمني…',
  },
  {
    id: 'roleplay',
    href: '/roleplay',
    title: 'رول بلاي',
    subtitle: 'مواقف حقيقية في لشبونة — كافيه، محطة، Finanças',
  },
];

export function TalkModeScreen() {
  const [last, setLast] = useState<TalkMode | null>(null);

  useEffect(() => {
    setLast(readLastMode());
  }, []);

  return (
    <div className="flex flex-col gap-6 px-4 pb-8 pt-4">
      <header className="flex items-center gap-3">
        <Link
          href="/path"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-v2-card text-v2-primary shadow-[var(--shadow-v2-soft)]"
          aria-label="رجوع"
        >
          <Icon name="arrow_forward" size={24} />
        </Link>
        <div>
          <h1 className="font-[family-name:var(--font-v2-display-ar)] text-2xl font-bold text-v2-primary">
            محادثة
          </h1>
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            ممارسة، كلام حر، دروس مخصصة، أو رول بلاي
          </p>
        </div>
      </header>

      <ul className="flex flex-col gap-3">
        {MODES.map((mode) => {
          const selected = last === mode.id;
          return (
            <li key={mode.id}>
              <Link
                href={mode.href}
                onClick={() => writeLastMode(mode.id)}
                className={[
                  'flex min-h-28 flex-col justify-center gap-1 rounded-v2-card px-5 py-5 shadow-[var(--shadow-v2-soft)] transition',
                  selected
                    ? 'bg-v2-primary text-white ring-2 ring-v2-action'
                    : 'bg-v2-card text-v2-primary',
                ].join(' ')}
                aria-current={selected ? 'true' : undefined}
              >
                <span className="font-[family-name:var(--font-v2-display-ar)] text-2xl font-bold">
                  {mode.title}
                </span>
                <span
                  className={[
                    'font-[family-name:var(--font-v2-arabic)] text-base',
                    selected ? 'text-white/85' : 'text-v2-ink-muted',
                  ].join(' ')}
                >
                  {mode.subtitle}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
