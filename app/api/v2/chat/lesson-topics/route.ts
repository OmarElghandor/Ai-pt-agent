import { NextResponse } from 'next/server';
import { isV2Enabled } from '@/lib/v2/flags';
import { loadLessonBank } from '@/lib/v2/chat';

export const runtime = 'nodejs';

/** Bank topic cards for «دروس مخصصة» picker (§0). */
export async function GET() {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const topics = loadLessonBank().map((t) => ({
    id: t.id,
    topic_eg: t.topic_eg,
  }));
  return NextResponse.json({ topics });
}
