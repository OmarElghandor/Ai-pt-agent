'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ChatSession } from '@/components/v2/chat';

function CustomChatInner() {
  const params = useSearchParams();
  const topic = params.get('topic');
  const q = params.get('q');
  return (
    <ChatSession
      mode="custom"
      bankTopicId={topic}
      initialTeachText={q}
      backHref="/talk/custom"
    />
  );
}

export default function CustomChatPage() {
  return (
    <Suspense fallback={<div className="p-4 text-center">…</div>}>
      <CustomChatInner />
    </Suspense>
  );
}
