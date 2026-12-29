import { createContext } from 'svelte';

export interface Status {
  text: string;
  level?: 'success' | 'warning' | 'error';
}

// Cove sets it around each widget, to show the status in the title bar
export const [getStatusSetter, setStatusSetter] = createContext<(status: Status | null) => void>();

// Shows a short text in the widget's title bar, which follows the data that read uses
export function useStatus(read: () => Status | false | null | undefined) {
  const show = getStatusSetter();
  $effect(() => {
    show(read() || null);
    return () => show(null);
  });
}
