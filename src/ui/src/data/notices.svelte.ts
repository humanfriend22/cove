const SHOWN_MS = 5_000;

interface Notice {
  text: string;
  action?: { label: string; run: () => unknown };
  isError?: boolean;
}

// One at a time, at the bottom of the screen
export const notices = $state<{ current?: Notice | undefined }>({});

let timer: number | undefined;

export function dismiss() {
  clearTimeout(timer);
  notices.current = undefined;
}

// Goes away by itself
export function showNotice(notice: Notice) {
  dismiss();
  notices.current = notice;
  timer = window.setTimeout(dismiss, SHOWN_MS);
}

// Stays until it is closed
export function showError(text: string) {
  dismiss();
  notices.current = { text, isError: true };
}

// For what has no form of its own that can show an error. Says whether it worked
export async function tryOrShowError(work: () => Promise<unknown>) {
  try {
    await work();
    return true;
  } catch (error) {
    showError((error as Error).message);
    return false;
  }
}
