/**
 * Next.js instrumentation — validates lesson packs once when the server starts.
 * @see https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'edge') return;
  const { assertValidLessonCatalogue } = await import('./lib/lessons');
  assertValidLessonCatalogue();

  if (
    process.env.NODE_ENV === 'production' &&
    !process.env.LEVEL_IMAGES_CONTINUE_SECRET?.trim()
  ) {
    console.error(
      '[v2-levels-images] LEVEL_IMAGES_CONTINUE_SECRET is missing in production — level image drain self-continue and chain recovery will not work until it is set',
    );
  }
}
