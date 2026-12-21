/** Phase 28 R11 · the command types, as frozen in `phase28Contracts.ts`. */
export { CommandError } from '../phase28Contracts';
export type { CommandContext, CommandDescriptor, CommandEffect } from '../phase28Contracts';
import type { CommandDescriptor } from '../phase28Contracts';

/** What a descriptor's `load()` resolves to: the one command it names. */
export type Command = Awaited<ReturnType<CommandDescriptor['load']>>;
export type CommandRun = Command['run'];

/** Every Phase 28 command name (plan §4), plus WP1's two selection steps for Alt + Shift + → / ←. */
export type CommandName =
  | 'sentence_at' | 'paragraph_at' | 'span_for_quote' | 'grow_selection' | 'shrink_selection'
  | 'resolve_location'
  | 'drop_placeholder' | 'lift_placeholder' | 'go_to_placeholder' | 'clear_placeholders'
  | 'get_color_meanings' | 'plan_annotation_pass' | 'start_second_pass'
  | 'recent_lookups' | 'open_lookup_history'
  | 'format_quote' | 'page_preview' | 'edit_meanings';
