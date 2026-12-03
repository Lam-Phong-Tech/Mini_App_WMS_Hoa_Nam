export interface P04SelectAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Anchored popup, outside the form layout. Measurements are window dp. */
export function p04SelectPlacement(
  anchor: P04SelectAnchor,
  viewport: { width: number; height: number; top: number; bottom: number },
  desiredHeight: number,
) {
  const gap = 6;
  const top = Math.max(0, viewport.top);
  const bottom = Math.max(top, viewport.height - viewport.bottom);
  const anchorBottom = Math.max(top, Math.min(anchor.y + anchor.height, bottom));
  const below = Math.max(0, bottom - anchorBottom - gap);
  const maxHeight = Math.min(desiredHeight, below);
  const width = Math.min(anchor.width, viewport.width);
  return {
    left: Math.max(0, Math.min(anchor.x, viewport.width - width)),
    top: Math.min(bottom, anchorBottom + gap),
    width,
    maxHeight,
  };
}
