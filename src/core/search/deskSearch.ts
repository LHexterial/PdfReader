import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { CatalogueEngine, CatalogueKind, DeskGroup, DeskQuery, DeskResult, FullTextEngine } from '../../types/search';
import type { searchDocument } from '../pdf/search';
import { readerStorage } from '../storage/db';

export interface DeskSearchDeps {
  loadCatalogue?: () => Promise<CatalogueEngine>;
  loadFullText?: () => Promise<FullTextEngine>;
  getCachedIds?: () => Promise<ReadonlySet<string>>;
  getDocumentNames?: () => Promise<ReadonlyMap<string, string>>;
  onFullTextDocuments?: (documents: number) => void;
  isFullTextEnabled?: () => boolean;
  getActiveDocument?: (documentId: string) => { pdfDoc: PDFDocumentProxy; name: string } | undefined;
  searchActiveDocument?: typeof searchDocument;
}

export const defaultEngines: Pick<DeskSearchDeps, 'loadCatalogue' | 'loadFullText'> = {
  loadCatalogue: () => import('./catalogue').then(m => m.catalogueEngine),
  loadFullText: () => import('./textIndexClient').then(m => m.fullTextEngine),
};

const catalogueGroups = [
  ['notes', ['note', 'highlight']],
  ['words', ['word', 'context']],
  ['terms', ['term']],
  ['bookmarks', ['bookmark']],
  ['headings', ['heading']],
  ['documents', ['document']],
] as const satisfies readonly [DeskGroup['id'], readonly CatalogueKind[]][];

const cap = 50;

function excerpt(text: string, ranges: DeskResult['marks']) {
  const snippet = text.slice(0, 160);
  const marks: DeskResult['marks'] = [];
  for (const [from, to] of ranges) {
    const start = Math.max(0, from);
    const end = Math.min(snippet.length, to);
    if (start < end) marks.push([start, end]);
  }
  return { snippet, marks };
}

export function createDeskSearch(deps: DeskSearchDeps = {}) {
  const {
    loadCatalogue = defaultEngines.loadCatalogue,
    loadFullText = defaultEngines.loadFullText,
    getCachedIds = async () => new Set(await readerStorage.listCachedDocumentIds()),
    getDocumentNames = async () => new Map((await readerStorage.listDocuments()).map(doc => [doc.id, doc.name])),
  } = deps;

  async function run(query: DeskQuery, signal?: AbortSignal, only?: DeskGroup['id']): Promise<DeskGroup[]> {
    signal?.throwIfAborted();
    const { scope, activeDocumentId } = query;
    const text = query.text.trim();
    if (!text || scope === 'commands') return [];
    const limit = only ? cap : Math.min(cap, query.limitPerGroup ?? (scope === 'everything' ? 3 : cap));
    if (limit <= 0) return [];

    if (scope === 'document') {
      if (!activeDocumentId || (only && only !== 'document')) return [];
      const active = deps.getActiveDocument?.(activeDocumentId);
      if (!active) return [];
      const find = deps.searchActiveDocument ?? (await import('../pdf/search')).searchDocument;
      signal?.throwIfAborted();
      const matches = await find(active.pdfDoc, text, signal);
      signal?.throwIfAborted();
      const results = matches.slice(0, limit).map((match, index): DeskResult => ({
        key: 'match:' + match.id, kind: 'match', documentId: activeDocumentId,
        documentName: active.name, page: match.pageNumber, cached: true, score: 1 / (1 + index * 0.001),
        ...excerpt(match.snippet, [[match.snippetStart, match.snippetEnd]]),
      }));
      return results.length ? [{ id: 'document', total: matches.length, results }] : [];
    }

    const wanted = (id: DeskGroup['id']) => (scope === 'everything' || scope === id) && (!only || only === id);
    const selected = catalogueGroups.filter(([id]) => wanted(id));
    const useCatalogue = selected.length > 0 && !!loadCatalogue;
    const useText = wanted('full-text') && loadFullText && (deps.isFullTextEnabled?.() ?? true);
    if (!useCatalogue && !useText) return [];

    const [cached, names, catalogue, fullText] = await Promise.all([
      getCachedIds(), useText ? getDocumentNames() : undefined,
      useCatalogue ? loadCatalogue() : undefined, useText ? loadFullText() : undefined,
    ]);
    signal?.throwIfAborted();

    async function fromCatalogue(engine: CatalogueEngine): Promise<DeskGroup[]> {
      signal?.throwIfAborted();
      await engine.ready();
      signal?.throwIfAborted();
      const groups = await Promise.all(selected.map(async ([id, kinds]) => {
        signal?.throwIfAborted();
        // Fetch both partitions independently so highly ranked contexts cannot crowd out saved words.
        let rows: DeskResult[];
        if (scope === 'words') {
          const [words, contexts] = await Promise.all([
            engine.search(text, ['word'], cap, signal), engine.search(text, ['context'], cap, signal),
          ]);
          signal?.throwIfAborted();
          rows = words.concat(contexts);
        } else {
          rows = await engine.search(text, kinds, cap, signal);
        }
        signal?.throwIfAborted();
        const results = rows.slice(0, limit).map(row => ({
          ...row, ...excerpt(row.snippet, row.marks),
          cached: row.documentId === undefined || cached.has(row.documentId),
        }));
        return { id, total: rows.length, results };
      }));
      signal?.throwIfAborted();
      return groups.filter(group => group.results.length);
    }

    let documents = 0;
    async function fromText(engine: FullTextEngine): Promise<DeskGroup[]> {
      signal?.throwIfAborted();
      const { hits, total, documents: count } = await engine.search(text, limit, signal);
      signal?.throwIfAborted();
      documents = count;
      const results = hits.slice(0, limit).map((hit): DeskResult => ({
        ...hit, ...excerpt(hit.snippet, hit.marks), key: `text:${hit.documentId}:${hit.page}`, kind: 'text',
        documentName: names?.get(hit.documentId), cached: cached.has(hit.documentId),
      }));
      return results.length && total > 0 ? [{ id: 'full-text', total, results }] : [];
    }

    const [groups, pages] = await Promise.all([
      catalogue ? fromCatalogue(catalogue) : [], fullText ? fromText(fullText) : [],
    ]);
    signal?.throwIfAborted();
    if (fullText) deps.onFullTextDocuments?.(documents);
    return [...groups, ...pages];
  }

  return {
    search: (query: DeskQuery, signal?: AbortSignal) => run(query, signal),
    async expandGroup(query: DeskQuery, groupId: DeskGroup['id'], signal?: AbortSignal) {
      const [group] = await run(query, signal, groupId);
      signal?.throwIfAborted();
      return group;
    },
  };
}

export async function search(query: DeskQuery, signal?: AbortSignal): Promise<DeskGroup[]> {
  signal?.throwIfAborted();
  // Outside React there is no live reader context. Consult the persisted preference.
  const needsIndex = query.text.trim() && (query.scope === 'everything' || query.scope === 'full-text');
  const enabled = !needsIndex || (await readerStorage.readPreferences())?.indexFullText !== false;
  signal?.throwIfAborted();
  const groups = await createDeskSearch({ isFullTextEnabled: () => enabled }).search(query, signal);
  signal?.throwIfAborted();
  return groups;
}
