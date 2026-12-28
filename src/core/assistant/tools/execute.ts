import { invoke, type Reading } from '../document';
import type { ChatCall } from '../../translation/aiProvider';
import { assistantTools } from './registry';
import { budget, navigationPage, type ToolKind, type ToolScope } from './policy';

// Validate the entire round before dispatching anything. Never execute a partial
// proposal batch or let another call piggyback on a navigation request.
export function checkRound(scope: ToolScope, calls: ChatCall[], seen: Set<string>) {
  if (!calls.length || seen.size + calls.length > budget.calls) return;
  const ids = new Set<string>();
  let kind: ToolKind | 'mixed' | undefined;
  for (const call of calls) {
    if (!call?.id.trim() || seen.has(call.id) || ids.has(call.id)) return;
    const found = assistantTools.resolve(scope, call.function.name);
    if (!found) return;
    // Among the reader controls, a page jump is one more view action.
    const next = scope.control && found === 'navigation' ? 'view' : found;
    kind = scope.view ? 'view' : kind && kind !== next ? 'mixed' : next;
    ids.add(call.id);
  }
  if ((kind === 'navigation' || kind === 'revise') && calls.length !== 1) return;
  for (const id of ids) seen.add(id);
  return kind;
}

export async function executeDocumentTool(scope: ToolScope, reading: Reading, call: ChatCall,
  question: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const { name, arguments: args } = call.function;
  const kind = assistantTools.resolve(scope, name);
  if (kind !== 'read' && kind !== 'navigation') return;
  if (kind === 'navigation' && scope.navigation !== navigationPage(question)) return;
  if (reading.isCurrent?.() === false) return;
  const result = await invoke(reading, name, args, question, signal);
  signal.throwIfAborted();
  return reading.isCurrent?.() === false ? undefined : result;
}
