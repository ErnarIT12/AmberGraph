/** After a button that goes away: on the next frame, focuses the first of these that can take it. */
export function focusNext(...selectors: string[]) {
  requestAnimationFrame(() => {
    for (const selector of selectors) {
      const element = document.querySelector<HTMLElement>(selector);
      if (element && !element.matches(':disabled')) return element.focus();
    }
  });
}

/** Where focus goes once the offer or the card of a composition has gone. */
export const focusStartActions = () =>
  focusNext('[data-ent-action="compose"]', '[data-ent-action="start"]', '#ent-title');
