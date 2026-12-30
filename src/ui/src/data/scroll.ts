const EDGE = 48;

// For every frame of a drag: scrolls while the pointer is near the top or bottom, also when it
// does not move. Whether it did
export function scrollNearEdge(scroller: Element, y: number) {
  const { top, bottom } = scroller.getBoundingClientRect();
  const past = Math.min(0, y - top - EDGE) + Math.max(0, y - bottom + EDGE);
  const before = scroller.scrollTop;
  scroller.scrollTop += past / 4;
  return scroller.scrollTop !== before;
}
