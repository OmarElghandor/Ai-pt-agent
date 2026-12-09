import {
  ConvoReviewUiPreview,
  type PreviewUi,
} from '@/components/v2/convoReview/ConvoReviewUiPreview';
import { notFound } from 'next/navigation';

const PREVIEW_UIS = new Set<PreviewUi>([
  'first',
  'correct',
  'fixed',
  'wrong',
  'scene',
  'end',
  'gave',
  'courtesy',
  'fits',
  'ltr',
]);

/**
 * Auth-free preview for screenshots (dev only).
 * `/dev/convo-preview?ui=correct|fixed|gave|courtesy|fits|ltr|…`
 */
export default async function DevConvoPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ ui?: string }>;
}) {
  if (process.env.NODE_ENV === 'production') notFound();
  const sp = await searchParams;
  const ui = (PREVIEW_UIS.has(sp.ui as PreviewUi)
    ? sp.ui
    : 'first') as PreviewUi;
  return <ConvoReviewUiPreview ui={ui} />;
}
