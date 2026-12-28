import type { UndoItem, UndoPlan, UndoRequest } from '../../core/assistant/tools/view';
import type { useReaderActions } from '../../store/useReaderStore';

type Reader = ReturnType<typeof useReaderActions>;

export interface Undone { undone: number; kept?: number }

/** One thing the assistant did, with the way back. It holds no permission: undoing saved data still asks. */
export interface Step {
  kind: 'view' | 'saved';
  /** What undoing it does, in the reader's language. */
  label: string;
  items?: UndoItem[];
  /** False once the reader has undone it some other way. */
  live?: () => boolean;
  undo: () => Undone | Promise<Undone>;
}

interface Task { id: string; documents: Set<string>; steps: (Step & { done?: boolean })[] }

// In memory only, like the reader's own undo history. A request keeps its id
// through every pause, so what follows a confirmation belongs to the same task.
const journals = new WeakMap<Reader, Task[]>();

export function logStep(reader: Reader, id: string | undefined, step: Step) {
  if (!id) return;
  const tasks = journals.get(reader) ?? [];
  journals.set(reader, tasks);
  let task = tasks.find(t => t.id === id);
  if (!task) tasks.push(task = { id, documents: new Set(), steps: [] });
  if (tasks.length > 20) tasks.shift();
  task.steps.push(step);
  const current = reader.getReaderState().opened?.docMeta.id;
  if (current) task.documents.add(current);
}

const isLive = (step: Task['steps'][number]) => !step.done && step.live?.() !== false;

// Newest first. A tab switch belongs to both documents, so it can be undone from either chat.
function tasksOf(reader: Reader, documentId: string) {
  return (journals.get(reader) ?? []).filter(t => t.documents.has(documentId))
    .map(t => t.steps.filter(isLive)).filter(steps => steps.length).reverse();
}

/** "Restore view" and undo share one record, so neither repeats the other. */
export function markRestored(reader: Reader, id: string | undefined) {
  for (const step of journals.get(reader)?.find(t => t.id === id)?.steps ?? []) if (step.kind === 'view') step.done = true;
}

/** For the model: kinds and counts only, never quotes, names or questions. */
export function describeTasks(reader: Reader, documentId: string) {
  return tasksOf(reader, documentId).slice(0, 5).map((steps, i) => {
    const views = steps.filter(s => s.kind === 'view').map(s => s.label);
    const saved = steps.filter(s => s.kind === 'saved').flatMap(s => s.items ?? []).map(item => item.label + ' p.' + item.page);
    return (i + 1) + '. ' + [views.length && 'view (' + views.join(', ') + ')', saved.length && 'saved (' + saved.slice(0, 12).join(', ') + ')'].filter(Boolean).join(' and ');
  }).join('; ');
}

export function planUndo(reader: Reader, documentId: string, { scope, task }: UndoRequest, zh: boolean): UndoPlan | undefined {
  const tasks = tasksOf(reader, documentId);
  const fits = (steps: Task['steps']) => scope !== 'view' || steps.some(s => s.kind === 'view');
  const picked = task === undefined ? tasks.find(fits) : tasks[task - 1];
  if (!picked || !fits(picked)) return;
  const steps = scope === 'last_action' ? picked.slice(-1) : scope === 'view' ? picked.filter(s => s.kind === 'view') : picked;
  const views = steps.filter(s => s.kind === 'view');
  return {
    saved: steps.some(s => s.kind === 'saved'),
    views: views.map(s => s.label).reverse(),
    items: steps.flatMap(s => s.items ?? []),
    async run() {
      let undone = 0, kept = 0, restored = 0, lost = 0;
      // Latest first, each on its own: one that can't be undone never blocks the others.
      for (const step of [...steps].reverse()) {
        if (!isLive(step)) continue;
        const result = await Promise.resolve().then(() => step.undo()).catch(() => undefined);
        if (!result) { lost++; continue; }
        step.done = true;
        if (step.kind === 'saved') undone += result.undone;
        else if (result.undone) restored++;
        else lost++;
        kept += result.kept ?? 0;
      }
      return { ok: undone + restored > 0, text: [
        restored && (zh ? '已恢复视图' : 'View restored'),
        undone && (zh ? `已撤销 ${undone} 项` : `Undone · ${undone}`),
        kept && (zh ? `${kept} 项已被你修改，予以保留` : `Kept because you edited them · ${kept}`),
        lost && (zh ? `${lost} 项无法撤销` : `Could not be undone · ${lost}`),
      ].filter(Boolean).join(' · ') || (zh ? '没有可撤销的内容' : 'Nothing to undo') };
    },
  };
}
