// Windows that float over the page. Rule for all of Cove: two of them never overlap
import type { Attachment } from 'svelte/attachments';
import { type Box, findPlace, type Point, type Size } from './place.ts';

interface Options {
  // Where it opens first
  start: (size: Size, screen: Size) => Point;
  // What it is dragged by. Without it, it cannot be dragged
  handle?: string;
  // To open where it was left, also after a reload
  name?: string;
  // Whether its lower part can be dragged off the screen, to see what is behind a high window
  canHang?: boolean;
  // On a phone it can keep the place it has from CSS, or cover the screen and be no window
  onPhone?: 'float' | 'docked' | 'cover';
}

interface Window {
  node: HTMLElement;
  place: () => void;
}
const windows: Window[] = [];

const phone = matchMedia('(max-width: 48rem)');
// What stays on the screen of one that hangs
const TITLE_HEIGHT = 64;

function boxOf(node: HTMLElement): Box {
  const { left, top, width, height } = node.getBoundingClientRect();
  return { left, top, width, height };
}

function placeAll() {
  // One after the other, each clear of those before it
  const waiting = windows.splice(0);
  for (const window of waiting) {
    windows.push(window);
    window.place();
  }
}

export function floating({ start, handle, name, canHang, onPhone = 'float' }: Options): Attachment {
  return element => {
    const node = element as HTMLElement;
    const key = name && `floating:${name}`;
    let wanted = key && (JSON.parse(localStorage.getItem(key) ?? 'null') as Point | null);

    function place() {
      const isFree = !phone.matches || onPhone === 'float';
      const free = { right: 'auto', bottom: 'auto', translate: 'none' };
      Object.assign(node.style, isFree ? free : { right: '', bottom: '', translate: '' });
      if (!isFree) {
        node.style.left = node.style.top = '';
        return;
      }
      const size = { width: node.offsetWidth, height: node.offsetHeight };
      const screen = { width: innerWidth, height: innerHeight };
      const others = windows.filter(other => other.node !== node).map(other => boxOf(other.node));
      const want = { ...(wanted || start(size, screen)), ...size };
      const { left, top } = findPlace(
        want,
        others,
        screen,
        canHang && wanted ? TITLE_HEIGHT : size.height,
      );
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
    }

    function onpointerdown(event: PointerEvent) {
      const target = event.target as Element;
      if (!handle || event.button !== 0 || !target.closest(handle)) return;
      if (target.closest('button, a, input') || (phone.matches && onPhone !== 'float')) return;
      const { left, top } = boxOf(node);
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
        if (key) localStorage.setItem(key, JSON.stringify(wanted));
      };
    }

    // One that covers the phone's screen has nothing beside it
    const window: Window = { node, place };
    const update = () => {
      const index = windows.indexOf(window);
      const isWindow = !phone.matches || onPhone !== 'cover';
      if (isWindow && index < 0) windows.push(window);
      if (!isWindow && index >= 0) windows.splice(index, 1);
      place();
    };
    update();
    const observer = new ResizeObserver(place);
    observer.observe(node);
    node.addEventListener('pointerdown', onpointerdown);
    phone.addEventListener('change', update);
    addEventListener('resize', placeAll);
    return () => {
      const index = windows.indexOf(window);
      if (index >= 0) windows.splice(index, 1);
      observer.disconnect();
      node.removeEventListener('pointerdown', onpointerdown);
      phone.removeEventListener('change', update);
      removeEventListener('resize', placeAll);
    };
  };
}

// At the bottom, in the middle
export const atBottom = ({ width, height }: Size, screen: Size): Point => ({
  left: (screen.width - width) / 2,
  top: screen.height - height - 24,
});
