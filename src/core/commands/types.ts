/** Phase 28 R11 · the command types, as frozen in `phase28Contracts.ts`. */
export { CommandError } from '../phase28Contracts';
export type { CommandContext, CommandDescriptor, CommandEffect } from '../phase28Contracts';
import type { CommandDescriptor } from '../phase28Contracts';

/** What a descriptor's `load()` resolves to: the one command it names. */
export type Command = Awaited<ReturnType<CommandDescriptor['load']>>;
export type CommandRun = Command['run'];

/** Reading craft and research desk command names. */
export type CommandName =
  | 'add_notebook_entry' | 'link_notebook_quote'
  | 'sentence_at' | 'paragraph_at' | 'span_for_quote' | 'grow_selection' | 'shrink_selection'
  | 'resolve_location'
  | 'drop_placeholder' | 'lift_placeholder' | 'go_to_placeholder' | 'clear_placeholders'
  | 'get_color_meanings' | 'plan_annotation_pass' | 'start_second_pass'
  | 'recent_lookups' | 'open_lookup_history'
  | 'format_quote' | 'page_preview' | 'edit_meanings'
  | 'identify_paper' | 'related_on_desk' | 'open_beside' | 'list_layouts' | 'open_layout' | 'save_layout'
  | 'list_collections' | 'assign_collection' | 'reading_activity' | 'open_reading_calendar' | 'show_shelf' | 'show_connections';
