// Where a floating window can be, so that it is never over another one
export interface Point {
  left: number;
  top: number;
}
export interface Size {
  width: number;
  height: number;
}
export type Box = Point & Size;

const GAP = 8;

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width + GAP &&
  b.left < a.left + a.width + GAP &&
  a.top < b.top + b.height + GAP &&
  b.top < a.top + a.height + GAP;

// The free place nearest to `want`. `visible` is how much of its height has to stay on the screen
export function findPlace(want: Box, others: Box[], screen: Size, visible = want.height): Point {
  const { width, height } = want;
  const maxLeft = Math.max(0, screen.width - width);
  const maxTop = Math.max(0, screen.height - Math.min(visible, height));
  const wanted = {
    left: Math.min(Math.max(0, want.left), maxLeft),
    top: Math.min(Math.max(0, want.top), maxTop),
  };
  // The nearest one always touches the edge of another window, or is where it was wanted
  const lefts = others.flatMap(({ left, width: w }) => [left - width - GAP, left + w + GAP]);
  const tops = others.flatMap(({ top, height: h }) => [top - height - GAP, top + h + GAP]);
  let best: Point | undefined;
  let shortest = Infinity;
  for (const left of [wanted.left, ...lefts]) {
    for (const top of [wanted.top, ...tops]) {
      if (left < 0 || left > maxLeft || top < 0 || top > maxTop) continue;
      const distance = Math.hypot(left - wanted.left, top - wanted.top);
      if (distance >= shortest) continue;
      if (others.some(other => overlaps({ left, top, width, height }, other))) continue;
      best = { left, top };
      shortest = distance;
    }
  }
  return best ?? wanted;
}
