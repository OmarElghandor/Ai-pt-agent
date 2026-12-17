/**
 * Structured job failures for bulk generation (24 §7.2).
 */

import type { V2JobFailureCode } from '@/lib/v2/mongo/models';

export type JobFailure = {
  code: V2JobFailureCode;
  message_eg: string;
  detail?: string;
  raw_output?: unknown;
  attempt: number;
  at: Date;
};

const MESSAGE_EG: Record<V2JobFailureCode, string> = {
  rate_limit: 'الـ API قفل من كتر الطلبات، هنجرب تاني كمان شوية',
  timeout: 'الخطوة أخدت وقت أطول من المسموح',
  provider_error: 'مشكلة من مزوّد الـ AI أو الصور',
  parse_error: 'رد الموديل مش بالشكل المتوقع',
  validation: 'الناتج كسر قاعدة من القواعد',
  spec_lint: 'مواصفات اليوم فيها أخطاء لازم تتصلح الأول',
  cost_cap: 'وصلنا لحد التكلفة',
  no_sheet: 'ناقص شييت الشخصية عشان الصورة',
  killed: 'العملية اتقطعت (ديبلوي أو تايم أوت)',
  unknown: 'حصلت مشكلة مش متوقعة',
};

export function messageEgForCode(code: V2JobFailureCode): string {
  return MESSAGE_EG[code] ?? MESSAGE_EG.unknown;
}

export function buildFailure(opts: {
  code: V2JobFailureCode;
  detail?: string;
  raw_output?: unknown;
  attempt: number;
  message_eg?: string;
  at?: Date;
}): JobFailure {
  return {
    code: opts.code,
    message_eg: opts.message_eg ?? messageEgForCode(opts.code),
    detail: opts.detail,
    raw_output: opts.raw_output,
    attempt: opts.attempt,
    at: opts.at ?? new Date(),
  };
}

export type ErrorClass =
  | { kind: 'transient'; code: 'rate_limit' | 'timeout' | 'provider_error'; countAttempt: boolean }
  | { kind: 'content'; code: 'parse_error' | 'validation' | 'spec_lint' | 'no_sheet' | 'cost_cap' }
  | { kind: 'fatal'; code: 'killed' | 'unknown' };

export function classifyJobError(err: unknown): ErrorClass {
  if (err == null) return { kind: 'fatal', code: 'unknown' };

  const o = typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const status =
    (typeof o?.status === 'number' ? o.status : null) ??
    (typeof o?.statusCode === 'number' ? o.statusCode : null) ??
    (typeof o?.code === 'number' ? o.code : null);
  const msg = err instanceof Error ? err.message : String(err);
  const errName = err instanceof Error ? err.name : '';
  const codeStr =
    typeof o?.code === 'string'
      ? o.code
      : typeof o?.failureCode === 'string'
        ? o.failureCode
        : '';

  if (
    status === 429 ||
    codeStr === 'rate_limit' ||
    /\b429\b/.test(msg) ||
    /rate.?limit/i.test(msg) ||
    /too many requests/i.test(msg)
  ) {
    return { kind: 'transient', code: 'rate_limit', countAttempt: false };
  }

  if (
    codeStr === 'timeout' ||
    (o as { isTimeout?: boolean } | null)?.isTimeout === true ||
    /timeout/i.test(msg) ||
    /ETIMEDOUT/i.test(msg) ||
    /aborted/i.test(msg)
  ) {
    return { kind: 'transient', code: 'timeout', countAttempt: true };
  }

  if (
    (typeof status === 'number' && status >= 500) ||
    /ECONNRESET|ENOTFOUND|EAI_AGAIN|fetch failed|network/i.test(msg) ||
    codeStr === 'provider_error'
  ) {
    return { kind: 'transient', code: 'provider_error', countAttempt: true };
  }

  if (
    codeStr === 'parse_error' ||
    /parse|JSON|invalid response/i.test(msg) ||
    /did not contain a call to the required tool/i.test(msg) ||
    /ToolChoiceViolation/i.test(msg) ||
    /ToolChoiceViolation/i.test(errName) ||
    /AI_ToolChoiceViolationError/i.test(errName) ||
    (/required tool/i.test(msg) && /call/i.test(msg))
  ) {
    // Tool-choice miss → parse_error (client already retried once).
    return { kind: 'content', code: 'parse_error' };
  }
  if (codeStr === 'validation' || /validation|fatal rule/i.test(msg)) {
    return { kind: 'content', code: 'validation' };
  }
  if (codeStr === 'spec_lint' || /lint/i.test(msg)) {
    return { kind: 'content', code: 'spec_lint' };
  }
  if (codeStr === 'no_sheet' || /no sheet|character sheet/i.test(msg)) {
    return { kind: 'content', code: 'no_sheet' };
  }
  if (codeStr === 'cost_cap' || /cost.?cap|over.?cap/i.test(msg)) {
    return { kind: 'content', code: 'cost_cap' };
  }
  if (codeStr === 'killed' || /killed|SIGTERM/i.test(msg)) {
    return { kind: 'fatal', code: 'killed' };
  }

  return { kind: 'fatal', code: 'unknown' };
}

/** Max attempts for counted transient errors (then fail). */
export const MAX_TRANSIENT_ATTEMPTS = 2;

export const RATE_LIMIT_BACKOFF_MS = 30_000;
