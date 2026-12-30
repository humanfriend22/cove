import type { EditorView } from 'prosekit/pm/view';

const SAFE = ['http:', 'https:', 'mailto:', 'tel:'];

// What was typed or pasted as a link, as a full address. Undefined when it is none, or could run code
export function toAddress(text: string) {
  const typed = text.trim();
  if (!typed || /\s/.test(typed)) return undefined;
  const isMail = /^[^/:@]+@[^/:@]+$/.test(typed);
  // A port looks like a scheme too, as in localhost:3000
  const hasScheme = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(typed);
  const address = isMail
    ? `mailto:${typed}`
    : hasScheme
      ? typed
      : `https://${typed.replace(/^\/\//, '')}`;
  const url = URL.parse(address);
  return url && SAFE.includes(url.protocol) ? url.href : undefined;
}

export function openLink(view: EditorView, event: MouseEvent) {
  const link = event.target instanceof Element && event.target.closest('a');
  if (!link) return false;
  event.preventDefault();
  // While editing, a plain click puts the cursor in it
  if (view.editable && !event.metaKey && !event.ctrlKey) return false;
  const address = toAddress(link.getAttribute('href') ?? '');
  if (address) window.open(address, '_blank', 'noopener');
  return true;
}
