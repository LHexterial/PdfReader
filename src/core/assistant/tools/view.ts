import { MIN_SCALE, MAX_SCALE } from '../../pdf/zoom';
import { navigationPage, viewQueries } from './policy';
import type { ResolvedLocale } from '../../../types';
import type { ChatCall } from '../../translation/aiProvider';

export const minPercent = MIN_SCALE * 100;
export const maxPercent = MAX_SCALE * 100;
export type ReviewedOperation =
  | { name: 'set_reading_preferences'; args: { theme: 'light' | 'sepia' | 'dark' } | { uiPercent: number } }
  | { name: 'close_saved_tab'; args: { index: number } }
  | { name: 'restore_tab' | 'save_layout'; args: Record<string, never> };

export type Operation = ReviewedOperation
  | { name: 'go_to'; args: { page: number } }
  | { name: 'set_zoom'; args: { percent: number } | { fit: 'fit-width' | 'fit-page' } }
  | { name: 'set_view_mode'; args: { mode: 'single' | 'double' } }
  | { name: 'split_view'; args: { direction: 'vertical' | 'horizontal' } }
  | { name: 'switch_tab' | 'focus_pane'; args: { index: number } }
  | { name: 'get_view_state' | 'list_tabs'; args: Record<string, never> };

export interface ViewReview {
  step: ReviewedOperation;
  current: () => boolean;
  target?: { id: string; name: string; page: number };
}
// `failed` means nothing changed and `text` says why.
export interface ViewResult { text: string; alreadyFocused?: boolean; failed?: boolean; restore?: () => boolean; review?: ViewReview;
  // `restore` gives way to anything the reader did since. `undo` answers an explicit
  // request, so it puts back what this step changed and nothing else.
  undo?: { label: string; run: () => boolean } }
export type ViewControl = (steps: Operation[]) => ViewResult;
// Everything a request needs to offer reader controls. It carries no document text or name.
export interface ViewAccess { control: ViewControl; isCurrent: () => boolean; pages: number; desktop: boolean; locale: ResolvedLocale;
  undo?: (request: UndoRequest) => UndoPlan | undefined;
  // What there is to undo, newest task first.
  undoable?: () => string;
  // The reader has not shared the PDF and has not refused either.
  askForPdf?: boolean }

export interface UndoRequest { scope: 'view' | 'last_action' | 'task'; task?: number }
export interface UndoItem { label: string; page: number; quote?: string; text?: string; color?: string }
export interface UndoPlan {
  // Saved data waits for the reader. A view alone goes back at once.
  saved: boolean;
  views: string[];
  items: UndoItem[];
  run: () => Promise<{ ok: boolean; text: string }>;
}
export function readUndo(raw: string): UndoRequest | undefined {
  try {
    const { scope, task, ...rest } = JSON.parse(raw);
    if (Object.keys(rest).length || !['view', 'last_action', 'task'].includes(scope)
      || (task !== undefined && (!Number.isInteger(task) || task < 1))) return;
    return { scope, task };
  } catch { return; }
}

function tool(name: Operation['name'], description: string, properties: Record<string, object> = {}) {
  return { type: 'function', function: { name, description, parameters: {
    type: 'object', additionalProperties: false, properties,
    required: name === 'set_zoom' || name === 'set_reading_preferences' ? [] : Object.keys(properties),
  } } };
}
const index = { type: 'integer', minimum: 1 };
export const viewTools = [
  tool('set_reading_preferences', 'Preview exactly one change to theme or desktop UI zoom.', {
    theme: { type: 'string', enum: ['light', 'sepia', 'dark'] },
    uiPercent: { type: 'integer', minimum: 75, maximum: 150, multipleOf: 5 },
  }),
  tool('save_layout', 'Open the reader layout dialog for user review.'),
  tool('close_saved_tab', 'Propose closing a cached tab by one-based index.', { index }),
  tool('restore_tab', 'Propose reopening the most recent tab closed through this assistant.'),
  tool('get_view_state', 'Look up the current PDF page, page count, zoom and layout.'),
  tool('set_zoom', 'Specify exactly one of percent or fit for the current pane.', {
    percent: { type: 'number', minimum: minPercent, maximum: maxPercent },
    fit: { type: 'string', enum: ['fit-width', 'fit-page'] },
  }),
  tool('set_view_mode', 'Change the page layout in the current pane.', { mode: { type: 'string', enum: ['single', 'double'] } }),
  tool('list_tabs', 'Look up the positions of the open tabs.'),
  tool('switch_tab', 'Switch to the explicitly requested tab by one-based position.', { index }),
  tool('split_view', 'Split the active pane. Use vertical for side by side, horizontal for top and bottom. The new right or bottom pane is focused automatically. To open a page there, call go_to directly after split_view in the same batch.',
    { direction: { type: 'string', enum: ['vertical', 'horizontal'] } }),
  tool('focus_pane', 'Focus a pane by one-based position.', { index }),
];

function parseStep(raw: string): Operation | undefined {
  const s = raw.trim().replace(/^(?:(?:请|麻烦)你?\s*(?:帮我|为我)?|帮我|为我|please\s+)\s*/i, '').replace(/[。！!.？?]$/, '').trim();
  if (/^(?:保存(?:当前)?布局|save (?:current )?layout)$/i.test(s)) return { name: 'save_layout', args: {} };
  if (/^(?:恢复(?:刚才|最近)?(?:关闭的)?标签页|restore (?:last )?tab|reopen last tab)$/i.test(s))
    return { name: 'restore_tab', args: {} };
  const close = /^(?:关闭第?\s*(\d+)\s*个?标签页|close tab (\d+))$/i.exec(s);
  if (close) return { name: 'close_saved_tab', args: { index: Number(close[1] ?? close[2]) } };
  const theme = /^(?:(?:切换到|切换为|改为|启用|使用)?(浅色|深色|护眼|棕褐色)(?:主题|模式)|(?:set|use|switch to) (light|dark|sepia) theme)$/i.exec(s);
  if (theme) {
    const color = (theme[1] ?? theme[2]).toLowerCase();
    return { name: 'set_reading_preferences', args: { theme: color === 'dark' || color === '深色' ? 'dark'
      : color === 'light' || color === '浅色' ? 'light' : 'sepia' } };
  }
  const size = /^(?:(?:将|把)?界面缩放(?:到|至|为)?|set ui zoom to)\s*(\d+)\s*[%％]$/i.exec(s);
  if (size) return { name: 'set_reading_preferences', args: { uiPercent: Number(size[1]) } };
  const page = navigationPage(s);
  if (page !== undefined) return { name: 'go_to', args: { page } };
  if (/^(?:当前视图|查看当前视图|当前缩放比例|show (?:current )?view|get view state)$/i.test(s))
    return { name: 'get_view_state', args: {} };
  if (/^(?:列出(?:所有|打开的)?标签页|查看标签页|list (?:open )?tabs)$/i.test(s))
    return { name: 'list_tabs', args: {} };
  const position = /^(?:切换到|切到|聚焦|打开)第?\s*(\d+)\s*个?(标签页|窗格)$/.exec(s)
    ?? /^(?:switch to|focus) (tab|pane) (\d+)$/i.exec(s);
  if (position) {
    const tab = /标签页|tab/i.test(s);
    return { name: tab ? 'switch_tab' : 'focus_pane', args: { index: Number(s.match(/\d+/)![0]) } };
  }
  if (/^(?:左右分屏|垂直分屏|split vertically|split side by side)$/i.test(s))
    return { name: 'split_view', args: { direction: 'vertical' } };
  if (/^(?:上下分屏|水平分屏|split horizontally)$/i.test(s))
    return { name: 'split_view', args: { direction: 'horizontal' } };
  const view = s.replace(/^(?:(?:把|将)?当前窗格|切换到|切换为|切到|改为|开启|设置为|switch to |set )\s*/i, '');
  const zoom = /^(?:(?:放大|缩小|缩放)(?:到|至|为)?|zoom(?: to)?|zoom level to)\s*(\d+(?:\.\d+)?)\s*[%％]$/i.exec(view);
  if (zoom) return { name: 'set_zoom', args: { percent: Number(zoom[1]) } };
  if (/^(?:适合宽度|适宽|适应宽度|fit width)$/i.test(view)) return { name: 'set_zoom', args: { fit: 'fit-width' } };
  if (/^(?:适合页面|整页|适应页面|fit page)$/i.test(view)) return { name: 'set_zoom', args: { fit: 'fit-page' } };
  if (/^(?:双页(?:模式|显示)?|double(?: page)?(?: mode)?)$/i.test(view)) return { name: 'set_view_mode', args: { mode: 'double' } };
  if (/^(?:单页(?:模式|显示)?|single(?: page)?(?: mode)?)$/i.test(view)) return { name: 'set_view_mode', args: { mode: 'single' } };
}

// Only combine changes within the same pane. Context switches end a turn.
function combines(steps: Operation[]) {
  return steps.length === 1 || (steps.length <= 3 && new Set(steps.map(s => s.name)).size === steps.length
    && steps.every(s => ['go_to', 'set_zoom', 'set_view_mode'].includes(s.name)));
}

export function viewPlan(question: string): Operation[] | undefined {
  const parts = question.trim().split(/(?:[，,、]\s*(?:然后|再|and\s+)?|然后|并且|并|\s+and\s+)/i);
  if (parts.length > 3) return;
  const steps: Operation[] = [];
  for (const part of parts) {
    const step = parseStep(part);
    if (!step) return;
    steps.push(step);
  }
  return combines(steps) ? steps : undefined;
}

export const isQuery = (name: string) => viewQueries.includes(name);

const oneOf = <T extends string>(value: unknown, ...options: T[]) => options.includes(value as T);
const position = (value: unknown) => Number.isInteger(value) && (value as number) >= 1;
const checks: Record<Operation['name'], (key: string, value: unknown) => boolean> = {
  go_to: (key, value) => key === 'page' && position(value),
  set_zoom: (key, value) => key === 'percent' ? Number.isFinite(value) : key === 'fit' && oneOf(value, 'fit-width', 'fit-page'),
  set_view_mode: (key, value) => key === 'mode' && oneOf(value, 'single', 'double'),
  split_view: (key, value) => key === 'direction' && oneOf(value, 'vertical', 'horizontal'),
  switch_tab: (key, value) => key === 'index' && position(value),
  focus_pane: (key, value) => key === 'index' && position(value),
  close_saved_tab: (key, value) => key === 'index' && position(value),
  set_reading_preferences: (key, value) => key === 'theme' ? oneOf(value, 'light', 'sepia', 'dark') : key === 'uiPercent' && Number.isFinite(value),
  save_layout: () => false, restore_tab: () => false, get_view_state: () => false, list_tabs: () => false,
};
const bare = ['save_layout', 'restore_tab', 'get_view_state', 'list_tabs'];

// Model arguments are checked field by field: every tool takes exactly one, or none.
export function readStep({ function: { name, arguments: args } }: ChatCall, desktop: boolean): Operation | undefined {
  if (!Object.hasOwn(checks, name)) return;
  let input;
  try { input = JSON.parse(args.trim() || '{}'); } catch { return; }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return;
  const entries = Object.entries(input);
  if (entries.length !== (bare.includes(name) ? 0 : 1)) return;
  if (entries.some(([key, value]) => !checks[name as Operation['name']](key, value) || (key === 'uiPercent' && !desktop))) return;
  return { name, args: input } as Operation;
}

export function matchesViewPlan(steps: Operation[], calls: ChatCall[]) {
  return calls.length === steps.length && steps.every((step, i) => {
    const fn = calls[i]?.function;
    if (step.name !== fn?.name) return false;
    try {
      const args = JSON.parse(fn.arguments);
      return args && typeof args === 'object' && !Array.isArray(args)
        && Object.keys(args).length === Object.keys(step.args).length
        && Object.entries(step.args).every(([k, v]) => Object.hasOwn(args, k) && args[k] === v);
    } catch { return false; }
  });
}

export function isViewQuery(question: string) {
  const name = viewPlan(question)?.[0].name;
  return name === 'get_view_state' || name === 'list_tabs';
}
