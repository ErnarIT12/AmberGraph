import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const ToolbarSlotContext = createContext<HTMLElement | null>(null);

export const ToolbarSlotProvider = ToolbarSlotContext.Provider;

/** Renders its children in the toolbar's action area, left of the search button. */
export function ToolbarActions({ children }: { children: ReactNode }) {
  const slot = useContext(ToolbarSlotContext);
  return slot ? createPortal(children, slot) : null;
}
