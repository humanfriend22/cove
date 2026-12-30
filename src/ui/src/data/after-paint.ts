// Runs once what is on the screen now has been painted, so that a new page shows before its data
export const afterPaint = (run: () => void) => requestAnimationFrame(() => setTimeout(run));
