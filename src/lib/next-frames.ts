/**
 * Two screen frames, so what was just changed is on the page. A tab in the background draws no
 * frames, hence the timer: without it the wait lasts until the person comes back to the tab.
 */
export function nextFrames(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    window.setTimeout(resolve, 200);
  });
}
