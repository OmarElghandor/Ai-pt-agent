/** Show example whenever the face carries one (including phrases). */
export function shouldShowCardExample(face: {
  example?: string | null;
}): boolean {
  return Boolean(face.example?.trim());
}
