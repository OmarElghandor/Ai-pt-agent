export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function tzHeaders(): Record<string, string> {
  return { 'x-timezone': deviceTimeZone() };
}
