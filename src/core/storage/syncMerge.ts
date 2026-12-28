import { mergePages } from '../notebook/model';
import { mergeDeskLayouts } from './deskLayoutsStorage';
import { mergeCitation, mergeCollections, mergeLibraryMeta } from '../library/mergeLibrary';
import { mergeEntryContexts, mergeGlossary, mergeKnownWords } from '../vocab/mergePhase22';
import { withContexts } from '../vocab/contextsRead';
import type { InferredOutline, PdfDocumentMeta, WorkspaceBackupV1 } from '../../types';
import { mergeColorMeanings } from './colorMeanings';
import { mergeTombstones } from './tombstones';

export { TOMBSTONE_TTL_MS } from './tombstones';

// Canonicalize property order for ties, including snapshots written by older clients.
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const record = item as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
}

function newer<T>(a: T, b: T, aTime: number, bTime: number): T {
  return a === b || aTime > bTime || (aTime === bTime && stableJson(a) >= stableJson(b)) ? a : b;
}

function collect<T>(
  records: readonly T[],
  keyOf: (record: T) => string,
  combine: (a: T, b: T) => T,
): [string, T][] {
  const byKey = new Map<string, T>();
  for (const record of records) {
    const key = keyOf(record);
    const previous = byKey.get(key);
    byKey.set(key, previous === undefined ? record : combine(previous, record));
  }
  return [...byKey.keys()].sort().map((key) => [key, byKey.get(key)!]);
}

function mergeRecords<T extends { updatedAt: number }>(
  records: readonly T[],
  keyOf: (record: T) => string,
  tombstones: Record<string, number>,
  combine: (a: T, b: T) => T = (a, b) => newer(a, b, a.updatedAt, b.updatedAt),
): T[] {
  return collect(records, keyOf, combine).flatMap(([key, record]) => {
    if (Object.hasOwn(tombstones, key) && tombstones[key] > record.updatedAt) return [];
    delete tombstones[key];
    return [record];
  });
}

/** Once an edit has its own timestamp, reopening either document does not change its priority. */
function mergeOutlineEdit<T>(a: T | undefined, b: T | undefined, at: number | undefined, bt: number | undefined,
  savedA: number, savedB: number): [T | undefined, number | undefined] {
  if (a === undefined) return [b, bt];
  if (b === undefined) return [a, at];
  if (at === undefined && bt === undefined) return [newer(a, b, savedA, savedB), undefined];
  return [newer(a, b, at ?? -1, bt ?? -1), Math.max(at ?? -1, bt ?? -1)];
}

export function mergeInferredOutlines(
  a: InferredOutline | undefined, b: InferredOutline | undefined, aTime: number, bTime: number,
): InferredOutline | undefined {
  if (!a || !b) return a ?? b;
  const winner = newer({ algorithm: a.algorithm, items: a.items }, { algorithm: b.algorithm, items: b.items },
    a.algorithm, b.algorithm);
  const aNames = a.edits?.renamed ?? {};
  const bNames = b.edits?.renamed ?? {};
  const ownTime = (times: Record<string, number> | undefined, id: string) =>
    times && Object.hasOwn(times, id) ? times[id] : undefined;
  const renameEntries: [string, string][] = [];
  const renameTimes: [string, number][] = [];
  for (const id of [...new Set([...Object.keys(aNames), ...Object.keys(bNames)])].sort()) {
    const [title, at] = mergeOutlineEdit(
      Object.hasOwn(aNames, id) ? aNames[id] : undefined, Object.hasOwn(bNames, id) ? bNames[id] : undefined,
      ownTime(a.edits?.renamedAt, id), ownTime(b.edits?.renamedAt, id), aTime, bTime,
    );
    if (title !== undefined) renameEntries.push([id, title]);
    if (at !== undefined) renameTimes.push([id, at]);
  }
  const removed = [...new Set([...(a.edits?.removed ?? []), ...(b.edits?.removed ?? [])])].sort();
  const [hidden, hiddenAt] = mergeOutlineEdit(a.hidden, b.hidden, a.hiddenAt, b.hiddenAt, aTime, bTime);
  return {
    ...winner,
    ...(a.edits || b.edits ? {
      edits: {
        renamed: Object.fromEntries(renameEntries), removed,
        ...(renameTimes.length ? { renamedAt: Object.fromEntries(renameTimes) } : {}),
      },
    } : {}),
    ...(hidden !== undefined ? { hidden } : {}),
    ...(hiddenAt !== undefined ? { hiddenAt } : {}),
  };
}

function mergeDocument(a: PdfDocumentMeta, b: PdfDocumentMeta): PdfDocumentMeta {
  const { importedPdfAnnotIds: aIds, pdfAnnotationsSuppressed: aSuppressed, inferredOutline: aOutline, glossary: aGlossary, citation: aCitation, ...aProgress } = a;
  const { importedPdfAnnotIds: bIds, pdfAnnotationsSuppressed: bSuppressed, inferredOutline: bOutline, glossary: bGlossary, citation: bCitation, ...bProgress } = b;
  const winner = newer(aProgress, bProgress, a.lastOpenedAt, b.lastOpenedAt);
  const importedIds = [...new Set([...(aIds ?? []), ...(bIds ?? [])])].sort();
  const glossary = mergeGlossary(aGlossary, bGlossary, a.lastOpenedAt, b.lastOpenedAt);
  const inferredOutline = mergeInferredOutlines(aOutline, bOutline, a.lastOpenedAt, b.lastOpenedAt);
  return {
    ...mergeLibraryMeta(winner, a, b),
    ...(aCitation || bCitation ? { citation: mergeCitation(aCitation, bCitation) } : {}),
    ...(glossary ? { glossary } : {}),
    ...(inferredOutline ? { inferredOutline } : {}),
    ...(aIds || bIds ? { importedPdfAnnotIds: importedIds } : {}),
    ...(aSuppressed !== undefined || bSuppressed !== undefined
      ? { pdfAnnotationsSuppressed: Boolean(aSuppressed || bSuppressed) } : {}),
  };
}

function mergePreference<T>(a: T | undefined, b: T | undefined, aTime: number, bTime: number) {
  return a === undefined ? b : b === undefined ? a : newer(a, b, aTime, bTime);
}

export function redactTranslation(settings: WorkspaceBackupV1['data']['translationSettings']) {
  if (!settings) return undefined;
  const { apiKey: _, ...ai } = settings.ai;
  return { ...settings, ai };
}

export function mergeWorkspaceSnapshots(
  local: WorkspaceBackupV1,
  remote: WorkspaceBackupV1,
  now = Date.now(),
): WorkspaceBackupV1 {
  const a = local.data;
  const b = remote.data;
  const tombstones = mergeTombstones(a.tombstones, b.tombstones, now);
  const readerPreferences = mergePreference(a.readerPreferences, b.readerPreferences, local.exportedAt, remote.exportedAt);
  const translationSettings = mergePreference(
    redactTranslation(a.translationSettings), redactTranslation(b.translationSettings), local.exportedAt, remote.exportedAt,
  );
  // Layouts and colour meanings have independent clocks. An older peer can omit either field.
  const empty = { layouts: [], marks: [] };
  const deskLayouts = a.deskLayouts || b.deskLayouts
    ? mergeDeskLayouts(a.deskLayouts ?? empty, b.deskLayouts ?? empty, now) : undefined;
  const colorMeanings = mergeColorMeanings(a.colorMeanings, b.colorMeanings);

  return {
    format: 'lexipdf-workspace-backup',
    version: 1,
    exportedAt: Math.max(local.exportedAt, remote.exportedAt),
    appVersion: newer(local.appVersion, remote.appVersion, local.exportedAt, remote.exportedAt),
    includesApiKey: false,
    data: {
      documents: collect([...a.documents, ...b.documents].map(({ level: _, keepCached: _keep, ...doc }) => doc), (doc) => doc.id, mergeDocument).map(([, doc]) => doc),
      ...(a.collections || b.collections ? { collections: mergeCollections(a.collections ?? [], b.collections ?? [], now) } : {}),
      annotations: mergeRecords([...a.annotations, ...b.annotations], (note) => note.id, tombstones.annotations),
      vocab: mergeRecords([...a.vocab, ...b.vocab], (entry) => entry.normalized, tombstones.vocab,
        (x, y) => mergeEntryContexts(newer(x, y, x.updatedAt, y.updatedAt), x, y))
        .map((entry) => entry.contexts ? withContexts(entry, entry.contexts) : entry),
      ...(a.knownWords || b.knownWords ? { knownWords: mergeKnownWords(a.knownWords ?? [], b.knownWords ?? []) } : {}),
      bookmarks: mergeRecords([...(a.bookmarks ?? []), ...(b.bookmarks ?? [])], (mark) => mark.id, tombstones.bookmarks),
      tombstones,
      ...(readerPreferences ? { readerPreferences } : {}),
      ...(translationSettings ? { translationSettings } : {}),
      ...(a.notebookPages || b.notebookPages ? { notebookPages: mergePages(a.notebookPages ?? [], b.notebookPages ?? []) } : {}),
      ...(deskLayouts ? { deskLayouts } : {}),
      ...(colorMeanings ? { colorMeanings } : {}),
    },
  };
}
