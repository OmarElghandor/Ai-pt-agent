import { getAuth } from '@/lib/v2/auth';

export const dynamic = 'force-dynamic';

/** Request-time handlers — build never evaluates assertAuthEnv(). */
export const GET = (request: Request) => getAuth().handler(request);
export const POST = (request: Request) => getAuth().handler(request);
