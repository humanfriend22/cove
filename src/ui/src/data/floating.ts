// Windows that float over the page. Rule for all of Cove: two of them never overlap
import type { Attachment } from 'svelte/attachments';
import { NARROW_SCREEN } from './utils.svelte.ts';

interface Point {
  left: number;
  top: number;
}
interface Size {
  width: number;
  height: number;
}
type Box = Point & Size;

interface Options {
  start: (size: Size, screen: Size) => Point;
  // What it is dragged by. Without it, it cannot be dragged
  handle?: string;
  // Whether its lower part can be dragged off the screen, to see what is behind a high window
  canHang?: boolean;
  // On a phone it can cover the screen, and then it is no window
  onPhone?: 'float' | 'cover';
}

const GAP = 8;
// What stays on the screen of one that hangs
const TITLE_HEIGHT = 64;

const phone = matchMedia(NARROW_SCREEN);
const windows = new Map<HTMLElement, () => void>();

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width + GAP &&
  b.left < a.left + a.width + GAP &&
  a.top < b.top + b.height + GAP &&
  b.top < a.top + a.height + GAP;

// The free place nearest to `want`. `visible` is how much of its height has to stay on the screen
function findPlace(want: Box, others: Box[], screen: Size, visible: number): Point {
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

// One after the other, each clear of those before it
function placeAll() {
  const waiting = [...windows];
  windows.clear();
  for (const [node, place] of waiting) {
    windows.set(node, place);
    place();
  }
}

export function floating({ start, handle, canHang, onPhone = 'float' }: Options): Attachment<HTMLElement> {
  return node => {
    let wanted: Point | undefined;
    const isWindow = () => !phone.matches || onPhone === 'float';

    function place() {
      if (!isWindow()) {
        Object.assign(node.style, { left: '', top: '', right: '', bottom: '', translate: '' });
        return;
      }
      Object.assign(node.style, { right: 'auto', bottom: 'auto', translate: 'none' });
      const size = { width: node.offsetWidth, height: node.offsetHeight };
      const screen = { width: innerWidth, height: innerHeight };
      const others = [...windows.keys()].filter(other => other !== node).map(other => other.getBoundingClientRect());
      const want = { ...(wanted ?? start(size, screen)), ...size };
      const { left, top } = findPlace(want, others, screen, canHang && wanted ? TITLE_HEIGHT : size.height);
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
    }

    function onpointerdown(event: PointerEvent) {
      const target = event.target as Element;
      if (!handle || event.button !== 0 || !isWindow()) return;
      if (!target.closest(handle) || target.closest('button, a, input')) return;
      const { left, top } = node.getBoundingClientRect();
      const [x, y] = [event.clientX - left, event.clientY - top];
      node.setPointerCapture(event.pointerId);
      node.onpointermove = ({ clientX, clientY }) => {
        wanted = { left: clientX - x, top: clientY - y };
        place();
      };
      node.onlostpointercapture = () => {
        node.onpointermove = node.onlostpointercapture = null;
        // Where it is, and not where the pointer went
        wanted = { left: parseFloat(node.style.left), top: parseFloat(node.style.top) };
      };
    }

    function update() {
      if (isWindow()) windows.set(node, place);
      else windows.delete(node);
      place();
    }
    update();
    const observer = new ResizeObserver(place);
    observer.observe(node);
    node.addEventListener('pointerdown', onpointerdown);
    phone.addEventListener('change', update);
    addEventListener('resize', placeAll);
    return () => {
      windows.delete(node);
      observer.disconnect();
      node.removeEventListener('pointerdown', onpointerdown);
      phone.removeEventListener('change', update);
      removeEventListener('resize', placeAll);
    };
  };
}

export const atBottom = ({ width, height }: Size, screen: Size): Point => ({
  left: (screen.width - width) / 2,
  top: screen.height - height - 24,
});
