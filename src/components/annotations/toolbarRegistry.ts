import type { ToolbarPreferences } from '../../types';

export const TOOLBAR_VERSION = 1;
export const MAX_TOOLBAR_VISIBLE = 14;

export const TOOLBAR_CATEGORIES = {
  annotate: ['undo', 'redo', 'select', 'area', 'area-ai', 'note', 'color', 'export'],
  read: ['lamp', 'ruler', 'auto-scroll', 'gloss', 'focus', 'fit-width', 'fit-page', 'fit-column', 'two-page', 'rotate',
    'trim-margins', 'bookmark', 'find', 'history-back', 'history-forward'],
  tools: ['palette', 'translation-settings', 'sidebar', 'inspector', 'split-vertical', 'buffers', 'divider'],
} as const;

export type ToolbarCategory = keyof typeof TOOLBAR_CATEGORIES;

export const TOOLBAR_CATALOG = new Map<string, { category: ToolbarCategory; repeatable: boolean }>();
for (const category of Object.keys(TOOLBAR_CATEGORIES) as ToolbarCategory[]) {
  for (const id of TOOLBAR_CATEGORIES[category]) {
    TOOLBAR_CATALOG.set(id, { category, repeatable: id === 'divider' });
  }
}

export const DEFAULT_TOOLBAR_ITEMS = ['undo', 'redo', 'divider', 'select', 'area', 'area-ai', 'note', 'color',
  'divider', 'gloss', 'export'] as const;

export function sanitizeToolbarPreferences(raw: unknown): ToolbarPreferences | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const { items: rawItems, version } = raw as Partial<ToolbarPreferences>;
  if (version !== TOOLBAR_VERSION || !Array.isArray(rawItems)) return;

  const seen = new Set<string>();
  const items = rawItems.filter((id) => {
    if (typeof id !== 'string') return false;
    const tool = TOOLBAR_CATALOG.get(id);
    if (!tool || (!tool.repeatable && seen.has(id))) return false;
    seen.add(id);
    return true;
  });
  if (items.length) return { items, version: TOOLBAR_VERSION };
}

export function resolveToolbarItems(toolbar?: ToolbarPreferences): string[] {
  return sanitizeToolbarPreferences(toolbar)?.items ?? [...DEFAULT_TOOLBAR_ITEMS];
}

export function isDefaultToolbar(items: readonly string[]): boolean {
  return items.length === DEFAULT_TOOLBAR_ITEMS.length && DEFAULT_TOOLBAR_ITEMS.every((id, index) => items[index] === id);
}
