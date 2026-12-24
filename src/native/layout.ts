import type { Rect, Size } from '../engine/types';

/** Whether a photo has a size. Some apps give 0 for one they do not know. */
export function isKnown(size: Size | null): size is Size {
  const isLength = (side: number) => Number.isFinite(side) && side > 0;
  return !!size && isLength(size.width) && isLength(size.height);
}

/** The same rect the engine computes. The whole page while the size is unknown. */
export function fitRect(page: Size, content: Size | null): Rect {
  if (!isKnown(content)) {
    return { x: 0, y: 0, width: page.width, height: page.height };
  }
  const scale = Math.min(
    page.width / content.width,
    page.height / content.height
  );
  const width = content.width * scale;
  const height = content.height * scale;
  return {
    x: (page.width - width) / 2,
    y: (page.height - height) / 2,
    width,
    height,
  };
}
