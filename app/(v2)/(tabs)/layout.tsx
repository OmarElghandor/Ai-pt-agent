import type { ReactNode } from 'react';
import { TabBar } from '@/components/v2/TabBar';
import { requireOnboardedUser } from '@/lib/v2/auth/requireOnboarded';

export default async function V2TabsLayout({ children }: { children: ReactNode }) {
  await requireOnboardedUser('/path');

  return (
    <>
      <div data-v2-tab-scroll className="flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-y-auto px-4 pb-20 pt-4">
        {children}
      </div>
      <TabBar />
    </>
  );
}
