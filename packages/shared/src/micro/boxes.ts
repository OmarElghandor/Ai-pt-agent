/** Scene region boxes as fractions of the 4:3 image (19 §3.3b). */

export type RegionBox = { x: number; y: number; w: number; h: number };

/** Pixel placement from fractions — same spot at any container width. */
export function boxToPixels(
  box: RegionBox,
  width: number,
  height: number,
): { left: number; top: number; width: number; height: number } {
  return {
    left: box.x * width,
    top: box.y * height,
    width: box.w * width,
    height: box.h * height,
  };
}

/** Test helper: pixel left at a given 4:3 width. */
export function sceneBoxLeftAtWidth(box: RegionBox, width: number): number {
  return boxToPixels(box, width, (width * 3) / 4).left;
}
