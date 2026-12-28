import type { CommandKey } from '../../utils/shortcuts';
import { register, runCommand } from './registry';
import type { CommandContext, CommandDescriptor, CommandName } from './types';

/**
 * Phase 28 R11 · every reader command as a static descriptor. The palette, the key dispatcher and the menus read
 * these, so their entries exist before any feature code loads; `load` imports the module the owning work order
 * fills in. Nothing here may import translation or AI code (guard test).
 */
type Descriptor = CommandDescriptor & { name: CommandName };

export const catalogue: readonly Descriptor[] = [
  { name: 'add_notebook_entry', labelKey: 'notebook.add', effect: 'write', palette: false,
    load: () => import('./notebook').then(module => module.addNotebookEntry) },
  { name: 'link_notebook_quote', labelKey: 'notebook.add', effect: 'write', palette: false,
    load: () => import('./notebook').then(module => module.linkNotebookQuote) },
  // Selection units (WP3)
  { name: 'sentence_at', labelKey: 'select.unitSentence', effect: 'read', palette: false,
    load: () => import('./selection').then((module) => module.sentenceAt) },
  { name: 'paragraph_at', labelKey: 'select.unitParagraph', effect: 'read', palette: false,
    load: () => import('./selection').then((module) => module.paragraphAt) },
  { name: 'span_for_quote', labelKey: 'dragQuote.handle', icon: 'DragQuote', effect: 'read', palette: false,
    load: () => import('./selection').then((module) => module.spanForQuote) },
  { name: 'grow_selection', labelKey: 'select.grow', shortcut: 'Alt + Shift + →', effect: 'session', palette: false,
    load: () => import('./selection').then((module) => module.growSelection) },
  { name: 'shrink_selection', labelKey: 'select.shrink', shortcut: 'Alt + Shift + ←', effect: 'session', palette: false,
    load: () => import('./selection').then((module) => module.shrinkSelection) },
  // Page input (WP4)
  { name: 'resolve_location', labelKey: 'palette.goTo', icon: 'Hash', effect: 'navigate', palette: true,
    load: () => import('./location').then((module) => module.locationCommand) },
  // Placeholders (WP5)
  { name: 'drop_placeholder', labelKey: 'palette.dropPlaceholder', icon: 'Placeholder', shortcut: 'M',
    effect: 'session', palette: true, load: () => import('./placeholders').then((module) => module.dropPlaceholder) },
  { name: 'lift_placeholder', labelKey: 'placeholder.lift', icon: 'Placeholder', effect: 'session', palette: false,
    load: () => import('./placeholders').then((module) => module.liftPlaceholder) },
  { name: 'go_to_placeholder', labelKey: 'palette.goToPlaceholder', icon: 'Placeholder', shortcut: "'",
    effect: 'session', palette: true, load: () => import('./placeholders').then((module) => module.goToPlaceholder) },
  { name: 'clear_placeholders', labelKey: 'palette.clearPlaceholders', icon: 'Placeholder', effect: 'session',
    palette: true, load: () => import('./placeholders').then((module) => module.clearPlaceholders) },
  // Page preview (WP6)
  { name: 'page_preview', labelKey: 'scrub.page', effect: 'read', palette: false,
    load: () => import('./preview').then((module) => module.pagePreview) },
  // Quotes (WP7)
  { name: 'format_quote', labelKey: 'dragQuote.handle', icon: 'DragQuote', effect: 'read', palette: false,
    load: () => import('./quote').then((module) => module.formatQuote) },
  // Colour meanings (WP8)
  { name: 'edit_meanings', labelKey: 'palette.editMeanings', icon: 'ColorMeanings', effect: 'session', palette: true,
    load: () => import('./meanings').then((module) => module.editMeanings) },
  // Second pass (WP9)
  { name: 'get_color_meanings', labelKey: 'meanings.title', icon: 'ColorMeanings', effect: 'read', palette: false,
    load: () => import('./annotations').then((module) => module.getColorMeanings) },
  { name: 'plan_annotation_pass', labelKey: 'pass.start', icon: 'SecondPass', effect: 'read', palette: false,
    load: () => import('./annotations').then((module) => module.planAnnotationPass) },
  { name: 'start_second_pass', labelKey: 'palette.secondPass', icon: 'SecondPass', shortcut: 'Shift + H',
    effect: 'navigate', palette: true, load: () => import('./annotations').then((module) => module.startSecondPass) },
  // Lookup history (WP11)
  { name: 'recent_lookups', labelKey: 'lookups.heading', icon: 'History', effect: 'read', palette: false,
    load: () => import('./lookups').then((module) => module.recentLookups) },
  { name: 'open_lookup_history', labelKey: 'palette.lookupHistory', icon: 'History', effect: 'session', palette: true,
    load: () => import('./lookups').then((module) => module.openLookupHistory) },
  // Research desk
  { name: 'identify_paper', labelKey: 'links.onDesk', effect: 'read', palette: false,
    load: () => import('./links').then((module) => module.identifyPaper) },
  { name: 'related_on_desk', labelKey: 'links.floatTitle', effect: 'read', palette: false,
    load: () => import('./links').then((module) => module.relatedOnDesk) },
  { name: 'open_beside', labelKey: 'links.openBeside', effect: 'navigate', palette: false,
    load: () => import('./openBeside').then((module) => module.openBeside) },
  { name: 'list_layouts', labelKey: 'layouts.title', icon: 'DeskLayout', effect: 'read', palette: false,
    load: () => import('./layouts').then((module) => module.listLayouts) },
  { name: 'open_layout', labelKey: 'palette.openLayout', icon: 'DeskLayout', effect: 'navigate', palette: false,
    load: () => import('./layouts').then((module) => module.openLayout) },
  { name: 'save_layout', labelKey: 'palette.saveLayout', icon: 'DeskLayout', shortcut: 'Ctrl / ⌘ + Alt + S', effect: 'write', palette: true,
    load: () => import('./layouts').then((module) => module.saveLayout) },
  { name: 'list_collections', labelKey: 'library.collections.label', effect: 'read', palette: false,
    load: () => import('./library').then((module) => module.listCollections) },
  { name: 'assign_collection', labelKey: 'library.menu.collections', effect: 'write', palette: false,
    load: () => import('./library').then((module) => module.assignCollection) },
  { name: 'reading_activity', labelKey: 'calendar.title', effect: 'read', palette: false,
    load: () => import('./activity').then((module) => module.readingActivity) },
  { name: 'open_reading_calendar', labelKey: 'palette.readingCalendar', icon: 'CalendarDays', effect: 'session', palette: true,
    load: () => import('./activity').then((module) => module.openReadingCalendar) },
  { name: 'show_shelf', labelKey: 'palette.showShelf', icon: 'LibraryBig', effect: 'session', palette: true,
    load: () => import('./library').then((module) => module.showShelf) },
  { name: 'show_connections', labelKey: 'palette.connections', icon: 'Cites', effect: 'session', palette: true,
    load: () => import('./links').then((module) => module.showConnections) },
];

/**
 * Commands in the Reading aids, Placeholders and Windows submenus.
 */
export const menuCommands: ReadonlySet<CommandName> = new Set<CommandName>([
  'save_layout', 'open_layout', 'list_layouts',
  'drop_placeholder', 'go_to_placeholder', 'lift_placeholder', 'clear_placeholders', 'start_second_pass',
]);

/** Commands that work without an open document; every other palette row is disabled on the desk. */
export const commandsWithoutDocument: ReadonlySet<CommandName> = new Set<CommandName>([
  'list_layouts', 'open_layout', 'list_collections', 'assign_collection', 'reading_activity', 'open_reading_calendar', 'show_shelf',
  'edit_meanings', 'get_color_meanings', 'recent_lookups', 'open_lookup_history',
]);

/** Phase 28 R10 · what each reader key runs: [command, args]. */
export const keyCommands: Readonly<Record<CommandKey, readonly [CommandName, unknown]>> = {
  'save-layout': ['save_layout', undefined],
  'select-grow': ['grow_selection', undefined],
  'select-shrink': ['shrink_selection', undefined],
  'toggle-second-pass': ['start_second_pass', { toggle: true }],
  'placeholder-toggle': ['drop_placeholder', { toggle: true }],
  'placeholder-next': ['go_to_placeholder', 'next'],
  'placeholder-previous': ['go_to_placeholder', 'previous'],
};

export function runKey(key: CommandKey, ctx: CommandContext): Promise<unknown> {
  const [name, args] = keyCommands[key];
  return runCommand(name, args, ctx);
}

catalogue.forEach(register);
export { get, list, runCommand } from './registry';
