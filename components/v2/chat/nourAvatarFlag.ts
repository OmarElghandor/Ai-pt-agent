/** Web Nour Rive avatar — off unless NEXT_PUBLIC_NOUR_AVATAR is true. */
export function isNourAvatarEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_NOUR_AVATAR?.trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'yes';
}

let happyHandler: (() => void) | null = null;

export function setNourAvatarHappyHandler(handler: (() => void) | null): void {
  happyHandler = handler;
}

/** Fire the in-file `happy` trigger on the mounted avatar, if any. */
export function fireNourAvatarHappy(): void {
  happyHandler?.();
}
