import { redirect } from 'next/navigation';

/** @deprecated Use /dev/sets-preview */
export default function NumbersPreviewRedirect() {
  if (process.env.NODE_ENV === 'production') {
    redirect('/');
  }
  redirect('/dev/sets-preview');
}
