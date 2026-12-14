import { NextResponse } from 'next/server';
import { serializeSignedCookie } from 'better-call';
import { isDevSignInEnabled } from '@/lib/v2/auth/devSignIn';
import { getAuthDb } from '@/lib/v2/auth/getAuthDb';

export const runtime = 'nodejs';

/**
 * Dev/CI only: create a session for the fixed test user.
 * Not registered for use in production — returns 404 when disabled.
 *
 * Uses Better Auth's internalAdapter + serializeSignedCookie so the
 * session cookie matches getSignedCookie / findSession exactly.
 */
export async function POST(req: Request) {
  if (!isDevSignInEnabled()) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  const body = (await req.json().catch(() => null)) as {
    email?: string;
    name?: string;
    role?: 'learner' | 'admin';
  } | null;

  const email = (body?.email ?? 'ci-test@az-talkie.local').toLowerCase();
  const name = body?.name ?? 'CI Test';
  const role = body?.role === 'admin' ? 'admin' : 'learner';

  try {
    const { getAuth } = await import('@/lib/v2/auth');
    const ctx = await getAuth().$context;

    let userRecord = await ctx.internalAdapter.findUserByEmail(email);
    let user = userRecord?.user ?? null;

    if (!user) {
      user = await ctx.internalAdapter.createUser(
        {
          email,
          name,
          emailVerified: true,
          role,
        },
        { method: 'test' },
      );
    }

    if (!user?.id) {
      return NextResponse.json({ error: 'user create failed' }, { status: 500 });
    }

    // Onboarding gate: ensure onboarded_at for convo routes.
    const db = await getAuthDb();
    const now = new Date();
    const existing = await db.collection('v2_users').findOne({ id: user.id });
    if (!existing?.onboarded_at) {
      await db.collection('v2_users').updateOne(
        { id: user.id },
        {
          $set: {
            onboarded_at: now,
            updatedAt: now,
            ...(role ? { role } : {}),
          },
        },
      );
    }

    const session = await ctx.internalAdapter.createSession(user.id);
    if (!session?.token) {
      return NextResponse.json({ error: 'session create failed' }, { status: 500 });
    }

    const setCookie = await serializeSignedCookie(
      ctx.authCookies.sessionToken.name,
      session.token,
      ctx.secret,
      {
        ...ctx.authCookies.sessionToken.attributes,
        expires: session.expiresAt,
      },
    );

    const res = NextResponse.json({
      ok: true,
      user: { id: user.id, email, name, role },
    });
    res.headers.append('Set-Cookie', setCookie);
    void req;
    return res;
  } catch (err) {
    console.error('[dev-signin]', err);
    return NextResponse.json({ error: 'signin failed' }, { status: 500 });
  }
}

export async function GET() {
  if (!isDevSignInEnabled()) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, hint: 'POST to create a test session' });
}
