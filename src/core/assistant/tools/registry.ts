import { viewTools } from './view';
import { tools } from '../document';
import { proposalTools } from '../proposal';
import { revisionTool } from '../revision';
import { budget, permits, type ToolKind, type ToolScope } from './policy';

// The last two touch nothing. One asks the reader for the PDF, the other keeps a
// multi-step request alive while a suggestion waits for review.
const taskTools = [
  { type: 'function', function: { name: 'undo_actions',
    description: 'Undo what you did earlier in this conversation. Scope view restores only the page, zoom, layout, panes, tab and theme. last_action undoes your single most recent action. task undoes everything from one request, view and saved items together. Never touches what the user made or edited. To reopen a closed tab use restore_tab.',
    parameters: { type: 'object', additionalProperties: false, required: ['scope'], properties: {
      scope: { type: 'string', enum: ['view', 'last_action', 'task'] },
      task: { type: 'integer', minimum: 1, description: 'Which task, counting back from 1 for the latest. Leave out for the latest.' },
    } } } },
  { type: 'function', function: { name: 'request_pdf_access',
    description: 'Ask the user to let you read the open PDF. Call it whenever the request depends on what the PDF says, or asks for a highlight, comment, bookmark or reading note.',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] } } },
  { type: 'function', function: { name: 'continue_after_review',
    description: 'Call beside a change the user must confirm, only when later steps depend on what they keep. You resume with the real result. Stay within ' + budget.rounds + ' tool rounds in total.',
    parameters: { type: 'object', additionalProperties: false, required: ['steps'], properties: {
      steps: { type: 'string', minLength: 1, maxLength: 200, description: 'The remaining steps, in the user’s language. Shown to the user.' },
    } } } },
];

type Definition = typeof taskTools[number] | typeof viewTools[number] | typeof tools[number] | typeof proposalTools[number] | typeof revisionTool;
interface Entry { definition: Definition; kind: ToolKind }

// UI scaling exists only in the desktop app, so the web never offers it.
function withoutDesktop(definition: Definition): Definition {
  const { function: fn } = definition;
  if (fn.name !== 'set_reading_preferences') return definition;
  const { uiPercent: _, ...properties } = fn.parameters.properties as Record<string, object>;
  return { ...definition, function: { ...fn, description: 'Preview a reading theme: light, sepia (easy on the eyes) or dark.',
    parameters: { ...fn.parameters, properties } } } as Definition;
}

export function createRegistry(entries: readonly Entry[]) {
  const catalogue = new Map<string, Entry>();
  for (const entry of entries) {
    const { name } = entry.definition.function;
    if (!name || catalogue.has(name)) throw new Error('Missing or duplicate assistant tool');
    catalogue.set(name, entry);
  }
  return {
    names: [...catalogue.keys()],
    definitions(scope: ToolScope) {
      return [...catalogue.values()].filter(entry => permits(scope, entry.kind, entry.definition.function.name))
        .map(entry => scope.control && !scope.desktop ? withoutDesktop(entry.definition) : entry.definition);
    },
    resolve(scope: ToolScope, name: string) {
      const entry = catalogue.get(name);
      return entry && permits(scope, entry.kind, entry.definition.function.name) ? entry.kind : undefined;
    },
  };
}

// Adding a provider schema does not implicitly grant access to a new tool.
const groups = new Map<string, ToolKind>([
  ['set_reading_preferences', 'view'], ['save_layout', 'view'], ['close_saved_tab', 'view'], ['restore_tab', 'view'],
  ['get_view_state', 'view'], ['set_zoom', 'view'], ['set_view_mode', 'view'],
  ['list_tabs', 'view'], ['switch_tab', 'view'], ['split_view', 'view'], ['focus_pane', 'view'],
  ['go_to', 'navigation'], ['search_document', 'read'], ['read_page', 'read'],
  ['propose_highlights', 'propose'], ['propose_notes', 'propose'],
  ['propose_bookmarks', 'propose'], ['propose_reading_notes', 'propose'],
  ['propose_text_revision', 'revise'],
  ['request_pdf_access', 'access'], ['continue_after_review', 'next'], ['undo_actions', 'undo'],
]);
export const assistantTools = createRegistry(
  [...tools, ...proposalTools, revisionTool, ...viewTools, ...taskTools].map(definition => {
    const kind = groups.get(definition.function.name);
    if (!kind) throw new Error('Missing assistant tool policy');
    return { definition, kind };
  }),
);
export const toolNames: readonly string[] = assistantTools.names;
