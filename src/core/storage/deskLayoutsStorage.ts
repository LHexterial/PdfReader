import { sanitizeSessionWindows } from '../layouts/serialize';
import {
  LAYOUT_MARK_COMPACT_DAYS, LAYOUT_MARK_COMPACT_MAX, LAYOUT_MARK_FULL_DAYS, LAYOUT_SANITY_CEILING, MAX_DESK_LAYOUTS,
  type CompactLayoutMark, type DeskLayout, type DeskLayoutsSync, type MergeDeskLayouts,
} from '../phase29Contracts';
import { getDatabase } from './db';

const DAY = 86400000;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const validId = (value: unknown): value is string => typeof value === 'string' && /^d_[a-z0-9]{10}$/.test(value);
const timestamp = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function sanitizeDeskLayout(raw: unknown): DeskLayout | undefined {
  if (!object(raw) || !object(raw.panels)) return;
  const { id, name, order, createdAt, updatedAt, removedAt, positions } = raw;
  const { sidebar, sidebarTab, inspector, inspectorTab } = raw.panels;
  const windows = sanitizeSessionWindows(raw);
  if (!windows || !validId(id) || typeof name !== 'string' || !name.trim() || name.trim().length > 40
    || typeof order !== 'number' || !Number.isFinite(order) || typeof positions !== 'boolean'
    || !timestamp(createdAt) || !timestamp(updatedAt) || (removedAt !== undefined && !timestamp(removedAt))
    || (sidebar !== 'open' && sidebar !== 'rail' && sidebar !== 'hidden') || typeof inspector !== 'boolean') return;
  const panels: DeskLayout['panels'] = { sidebar, inspector };
  if (typeof sidebarTab === 'string') panels.sidebarTab = sidebarTab;
  if (typeof inspectorTab === 'string') panels.inspectorTab = inspectorTab;
  return { id, name: name.trim(), order, ...windows, panels, positions, createdAt, updatedAt,
    ...(removedAt !== undefined ? { removedAt } : {}) };
}

type Item = DeskLayout | CompactLayoutMark;
const time = (item: Item) => Math.max('updatedAt' in item ? item.updatedAt : -1, item.removedAt ?? -1);
const byId = (a: Item, b: Item) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
// Same ordering as mergeCollections, with the sanitized tree and panels deciding any remaining tie.
const tie = (item: Item) => JSON.stringify([item.removedAt !== undefined, item.removedAt,
  ...('name' in item ? [item.name, item.order, item.createdAt, item.updatedAt, item] : [])]);

function resolve(items: Iterable<Item>, now?: number): DeskLayoutsSync {
  const winners = new Map<string, Item>();
  for (const item of items) {
    const old = winners.get(item.id);
    if (!old || time(item) > time(old) || (time(item) === time(old) && tie(item) > tie(old))) winners.set(item.id, item);
  }

  const live: DeskLayout[] = [];
  const removed: DeskLayout[] = [];
  const marks: CompactLayoutMark[] = [];
  for (const item of winners.values()) {
    if (item.removedAt === undefined) {
      if ('tree' in item) live.push(item);
      continue;
    }
    const age = now === undefined ? 0 : now - item.removedAt;
    if (age >= LAYOUT_MARK_COMPACT_DAYS * DAY) continue;
    if ('tree' in item && age < LAYOUT_MARK_FULL_DAYS * DAY) removed.push(item);
    else marks.push({ id: item.id, removedAt: item.removedAt });
  }
  live.sort((a, b) => b.updatedAt - a.updatedAt || byId(a, b));
  marks.sort((a, b) => b.removedAt - a.removedAt || byId(a, b));
  // Do not expire or truncate marks during parsing: the other device may still have a stale live copy.
  if (now !== undefined) marks.splice(LAYOUT_MARK_COMPACT_MAX);
  return { layouts: [...live.slice(0, LAYOUT_SANITY_CEILING), ...removed].sort(byId), marks };
}

export function sanitizeDeskLayouts(raw: unknown): DeskLayoutsSync {
  const items: Item[] = [];
  if (object(raw)) {
    if (Array.isArray(raw.layouts)) for (const value of raw.layouts) {
      const layout = sanitizeDeskLayout(value);
      if (layout) items.push(layout);
    }
    if (Array.isArray(raw.marks)) for (const mark of raw.marks) {
      if (object(mark) && validId(mark.id) && timestamp(mark.removedAt)) items.push({ id: mark.id, removedAt: mark.removedAt });
    }
  }
  return resolve(items);
}

export const mergeDeskLayouts: MergeDeskLayouts = (a, b, now) =>
  resolve([...a.layouts, ...a.marks, ...b.layouts, ...b.marks], now);

export function layoutSaveError(layouts: readonly DeskLayout[], name: string, editingId?: string) {
  const live = layouts.filter(layout => layout.removedAt === undefined);
  if (!editingId && live.length >= MAX_DESK_LAYOUTS) return 'layouts.full';
  if (live.some(layout => layout.id !== editingId && layout.name.toLowerCase() === name.trim().toLowerCase())) {
    return 'layouts.duplicateName';
  }
}

export const deskLayoutsStorage = {
  async read() {
    return sanitizeDeskLayouts(await (await getDatabase()).get('settings', 'deskLayouts'));
  },
  async write(value: DeskLayoutsSync) {
    await (await getDatabase()).put('settings', sanitizeDeskLayouts(value), 'deskLayouts');
  },
  async merge(value: DeskLayoutsSync, now: number) {
    const tx = (await getDatabase()).transaction('settings', 'readwrite');
    const current = sanitizeDeskLayouts(await tx.store.get('deskLayouts'));
    const next = mergeDeskLayouts(current, sanitizeDeskLayouts(value), now);
    await tx.store.put(next, 'deskLayouts');
    await tx.done;
    return next;
  },
};
