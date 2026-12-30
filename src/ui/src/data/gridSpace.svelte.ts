// What the grid blocks of a document share: how it is shown, and the widget that is dragged
import { getContext, setContext } from 'svelte';
import type { EditorView } from 'prosekit/pm/view';
import {
  breakLine,
  CELL_REM,
  type Drop,
  fitTo,
  type Gap,
  findWidgetIn,
  gridOf,
  moveBlock,
  moveIn,
  moveWidget,
  putIn,
  wholeAt,
} from './grid.ts';
import { scrollNearEdge } from './scroll.ts';

interface Point {
  x: number;
  y: number;
}
interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Drag {
  id: string;
  // The whole block, and not only this widget
  isBlock: boolean;
  // Where the widget hangs from the pointer
  ghost: Rect;
  drop?: Drop | undefined;
  // Where the text would open
  mark?: Rect | undefined;
}

const DRAG_AFTER = 4;
const LONG_PRESS_MS = 400;
// A finger is never quite still
const STILL = 8;

export const cellSize = () =>
  CELL_REM * parseFloat(getComputedStyle(document.documentElement).fontSize);

const contains = ({ left, top, width, height }: Rect, { x, y }: Point) =>
  x >= left && x <= left + width && y >= top && y <= top + height;

const KEY = Symbol('grid-space');
export const useGridSpace = () => getContext<GridSpace>(KEY);
export const shareGridSpace = (space: GridSpace) => setContext(KEY, space);

export class GridSpace {
  editing = $state(false);
  columns = $state(16);
  breakText = $state(true);
  // How many columns there is room for on this screen
  available = $state(Infinity);
  // Shown as wide as it is and then scaled, so there is always room for its columns
  isScaled = $state(false);
  // The widget that is set up
  selected = $state<string>();
  drag = $state.raw<Drag>();

  // From a press on a widget, or on a block's handle, until it is let go
  grab(view: EditorView, event: PointerEvent, element: HTMLElement, id: string, isBlock = false) {
    const start = { x: event.clientX, y: event.clientY };
    let pointer = start;
    const isTouch = event.pointerType === 'touch';
    const scroller = element.closest('.document-scroll')!;
    const { left, top, width, height } = element.getBoundingClientRect();
    let frame = 0;

    const follow = () => {
      const ghost = {
        left: left + pointer.x - start.x,
        top: top + pointer.y - start.y,
        width,
        height,
      };
      const isInside = contains(scroller.getBoundingClientRect(), pointer);
      const found = isInside ? this.#findDrop(view, id, isBlock, pointer, ghost) : undefined;
      this.drag = { id, isBlock, ghost, ...found };
    };
    const begin = () => {
      follow();
      const step = () => {
        if (scrollNearEdge(scroller, pointer.y)) follow();
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    // On a touch screen the handle is only for dragging, but a swipe on a widget scrolls
    const press = isTouch && !isBlock ? setTimeout(begin, LONG_PRESS_MS) : undefined;

    const move = ({ clientX, clientY, pointerId }: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      pointer = { x: clientX, y: clientY };
      if (this.drag) return follow();
      const distance = Math.hypot(clientX - start.x, clientY - start.y);
      if (press === undefined) {
        if (distance > DRAG_AFTER) begin();
      } else if (distance > STILL) stop();
    };
    const end = ({ pointerId }: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      const { drag } = this;
      stop();
      if (!drag) {
        if (!isBlock) this.selected = id;
        return;
      }
      const { drop } = drag;
      if (!drop) return;
      const found = findWidgetIn(view.state.doc, id);
      const tr =
        isBlock && found && 'gap' in drop
          ? moveBlock(view.state, found.pos, drop)
          : moveWidget(view.state, id, drop, this.columns);
      if (tr) view.dispatch(tr);
    };
    const cancel = ({ pointerId }: PointerEvent) => {
      if (pointerId === event.pointerId) stop();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !this.drag) return;
      event.preventDefault();
      event.stopPropagation();
      stop();
    };
    // Or the page would scroll under a finger that drags
    const touchmove = (event: TouchEvent) => {
      if (this.drag || isBlock) event.preventDefault();
    };
    const stop = () => {
      clearTimeout(press);
      cancelAnimationFrame(frame);
      this.drag = undefined;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', keydown, true);
      window.removeEventListener('touchmove', touchmove);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', keydown, true);
    window.addEventListener('touchmove', touchmove, { passive: false });
  }

  #findDrop(
    view: EditorView,
    id: string,
    isBlock: boolean,
    pointer: Point,
    corner: Rect,
  ): Pick<Drag, 'drop' | 'mark'> | undefined {
    const { doc } = view.state;
    const source = findWidgetIn(doc, id);
    if (!source) return;
    const cell = cellSize();
    let over: number | undefined;
    doc.forEach((node, pos) => {
      if (node.type.name === 'grid' && contains(blockOf(view, pos), pointer)) over = pos;
    });

    if (over !== undefined && isBlock && over === source.pos) return;
    if (over !== undefined && !isBlock) {
      const box = blockOf(view, over);
      const x = Math.round((corner.left - box.left) / cell);
      const y = Math.round((corner.top - box.top) / cell);
      const grid = fitTo(gridOf(doc.nodeAt(over)!), this.columns);
      if (over === source.pos) return { drop: { pos: over, grid: moveIn(grid, id, x, y) } };
      // Stacked on a narrow screen, it has no places to drop on
      const isOpen = !grid.locked && grid.w <= this.available;
      const put = isOpen ? putIn(grid, source.widget, x, y) : undefined;
      if (put) return { drop: { pos: over, grid: put } };
    }

    const page = view.dom.getBoundingClientRect();
    const style = getComputedStyle(view.dom);
    const [start, end] = [
      page.left + parseFloat(style.paddingLeft),
      page.right - parseFloat(style.paddingRight),
    ];
    const at =
      over ??
      view.posAtCoords({
        left: Math.min(Math.max(pointer.x, start + 1), end - 1),
        top: Math.min(Math.max(pointer.y, page.top + 1), page.bottom - 1),
      })?.pos;
    if (at === undefined) return;
    const side = pointer.x < (start + end) / 2 ? 'left' : 'right';

    const gap = this.breakText ? breakLine(view.state, at) : undefined;
    if (gap && 'line' in gap) {
      const { left, top, bottom } = view.coordsAtPos(gap.line + 1 + gap.from);
      const mark = { left: left - 1, top, width: 2, height: bottom - top };
      return { drop: { gap, side }, mark };
    }
    const whole = wholeAt(view.state, at);
    const [first, last] = [boxAt(view, whole.start), boxAt(view, lastIn(view, whole.end))];
    if (!first || !last) return;
    const isAbove = pointer.y < (first.top + last.top + last.height) / 2;
    const edge: Gap = gap ?? { pos: isAbove ? whole.start : whole.end };
    if (!('pos' in edge)) return;
    // Beside the line it goes above or below, which is not always the edge of the whole
    const above = edge.pos === whole.start ? first : boxAt(view, lastIn(view, edge.pos));
    if (!above) return;
    const top = edge.pos === whole.start ? above.top : above.top + above.height;
    return { drop: { gap: edge, side }, mark: { left: start, top, width: end - start, height: 2 } };
  }
}

const lastIn = ({ state }: EditorView, end: number) =>
  end - (state.doc.resolve(end).nodeBefore?.nodeSize ?? 0);

const blockOf = (view: EditorView, pos: number) =>
  (view.nodeDOM(pos) as HTMLElement).querySelector('.grid-block')!.getBoundingClientRect();

function boxAt(view: EditorView, pos: number): Rect | undefined {
  if (view.state.doc.nodeAt(pos)?.type.name === 'grid') return blockOf(view, pos);
  const element = view.nodeDOM(pos);
  return element instanceof HTMLElement ? element.getBoundingClientRect() : undefined;
}
