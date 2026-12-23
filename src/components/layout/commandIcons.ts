import type { ComponentType } from 'react';
import { Cites, DeskLayout } from '../icons/desk';
import { CalendarDays, Hash, History, LibraryBig } from 'lucide-react';
import { ColorMeanings, DragQuote, Placeholder, SecondPass } from '../icons/craft';

/**
 * Phase 28 · command descriptors name their icon (R11); the components live here, imported only by lazy chunks
 * (the palette and the menu rows), so no icon joins the first-load set.
 */
export const commandIcons: Record<string, ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>> = {
  CalendarDays, Cites, DeskLayout, LibraryBig, ColorMeanings, DragQuote, Hash, History, Placeholder, SecondPass,
};
