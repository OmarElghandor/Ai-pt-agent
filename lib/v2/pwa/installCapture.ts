/**
 * Early PWA install-prompt capture (singleton).
 * Call init() once from app startup (PwaBootstrap) so beforeinstallprompt
 * is not missed if the homepage mounts later.
 */

const DISMISS_KEY = 'v2_pwa_install_dismissed_until';
const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type Listener = () => void;

let initialized = false;
let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let sessionDismissed = false;
const listeners = new Set<Listener>();

function notify() {
  refreshSnapshot();
  for (const fn of listeners) fn();
}

function readDismissedUntil(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function writeDismissedUntil(until: number) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISS_KEY, String(until));
  } catch {
    /* private mode / quota */
  }
}

export function isDismissed(): boolean {
  if (sessionDismissed) return true;
  const until = readDismissedUntil();
  if (until == null) return false;
  if (Date.now() >= until) {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(DISMISS_KEY);
      } catch {
        /* ignore */
      }
    }
    return false;
  }
  return true;
}

export function dismissInstallPrompt() {
  sessionDismissed = true;
  writeDismissedUntil(Date.now() + DISMISS_MS);
  deferred = null;
  notify();
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
  } catch {
    /* ignore */
  }
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ desktop UA
  return (
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1
  );
}

export function canInstall(): boolean {
  return deferred != null && !installed && !isDismissed() && !isStandalone();
}

export function isInstalled(): boolean {
  return installed || isStandalone();
}

export type PwaInstallSnapshot = {
  canInstall: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  dismissed: boolean;
};

let cachedSnapshot: PwaInstallSnapshot = {
  canInstall: false,
  isInstalled: false,
  isIOS: false,
  isStandalone: false,
  dismissed: false,
};

function refreshSnapshot(): PwaInstallSnapshot {
  const next: PwaInstallSnapshot = {
    canInstall: canInstall(),
    isInstalled: isInstalled(),
    isIOS: isIOS(),
    isStandalone: isStandalone(),
    dismissed: isDismissed(),
  };
  const prev = cachedSnapshot;
  if (
    prev.canInstall === next.canInstall &&
    prev.isInstalled === next.isInstalled &&
    prev.isIOS === next.isIOS &&
    prev.isStandalone === next.isStandalone &&
    prev.dismissed === next.dismissed
  ) {
    return prev;
  }
  cachedSnapshot = next;
  return next;
}

export function getSnapshot(): PwaInstallSnapshot {
  return refreshSnapshot();
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function install(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (typeof window === 'undefined' || !deferred) return 'unavailable';
  const event = deferred;
  deferred = null;
  notify();
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'dismissed') {
      dismissInstallPrompt();
    }
    notify();
    return outcome;
  } catch {
    notify();
    return 'unavailable';
  }
}

export function initInstallCapture() {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  if (isStandalone()) {
    installed = true;
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    if (isDismissed() || installed || isStandalone()) return;
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    sessionDismissed = false;
    notify();
  });
}

export async function registerServiceWorker() {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  // Dev: never register — SW would intercept Turbopack/HMR chunks and flood Network.
  // Also drop any leftover registration from an earlier session.
  if (process.env.NODE_ENV === 'development') {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    } catch {
      /* ignore */
    }
    return;
  }
  try {
    await navigator.serviceWorker.register('/sw.js');
  } catch {
    /* registration failure is non-fatal */
  }
}
