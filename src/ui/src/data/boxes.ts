// The checkbox of a line in a checklist
import type { EditorView } from 'prosekit/pm/view';

type GetPos = () => number | undefined;

export function drawBox(isChecked: boolean, toggle: (view: EditorView, getPos: GetPos) => void) {
  return (view: EditorView, getPos: GetPos) => {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'box-of-task';
    box.checked = isChecked;
    box.addEventListener('mousedown', event => event.preventDefault());
    box.addEventListener('click', () => toggle(view, getPos));
    return box;
  };
}
