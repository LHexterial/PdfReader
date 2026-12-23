import { openConnections } from '../../store/connectionsView';
import { libraryConnectionFilter } from '../../store/libraryConnectionFilter';
import { openLibrary } from '../../store/libraryView';
import type { Connection } from '../phase29Contracts';
import { readerStorage } from '../storage/db';
import { paperLinksStorage } from '../storage/paperLinksStorage';
import { CommandError } from './types';
import type { Command } from './types';

async function documentName(id: unknown) {
  if (typeof id !== 'string') throw new CommandError('invalid', 'documentId');
  const meta = await readerStorage.getDocument(id);
  if (!meta) throw new CommandError('not-found', id);
  return meta.name;
}

/** `identify_paper` · title, authors' first family name, year and identifiers, as the indexer found them. */
export const identifyPaper: Command = {
  async run(id) {
    if (id === undefined) return;
    await documentName(id);
    return (await paperLinksStorage.get(id as string))?.identity;
  },
};

/** `related_on_desk` · the papers here that this one cites, and those that cite it. A row's label, page and top say
    where the reference is: in this paper for `cites`, in the other for `citedBy`. */
export const relatedOnDesk: Command = {
  async run(id) {
    if (id === undefined) return;
    await documentName(id);
    const { linksClient } = await import('../links/linksClient');
    const graph = await linksClient.current().catch(() => { throw new CommandError('aborted', 'connections'); });
    const rows = (connections: readonly Connection[] = [], side: 'from' | 'to') =>
      Promise.all(connections.map(async connection => {
        const documentId = connection[side];
        const { confidence, label, page, top } = connection;
        const title = (await paperLinksStorage.get(documentId))?.identity.title ?? await documentName(documentId);
        return { documentId, title, confidence, label, page, top };
      }));
    const [cites, citedBy] = await Promise.all([
      rows(graph.cites.get(id as string), 'to'), rows(graph.citedBy.get(id as string), 'from'),
    ]);
    return { cites, citedBy };
  },
};
/** `show_connections` · the Connections float of the open document. With a document's id, the Library shows that paper and
    its direct connections, in the view the reader uses. */
export const showConnections: Command = {
  async run(id, { documentId }) {
    if (id === undefined) {
      if (!documentId) throw new CommandError('no-document');
      return openConnections({ documentId });
    }
    const name = await documentName(id);
    const [{ linksClient }, record] = await Promise.all([import('../links/linksClient'), paperLinksStorage.get(id as string)]);
    const graph = await linksClient.current().catch(() => { throw new CommandError('aborted', 'connections'); });
    openLibrary({ reveal: id as string });
    libraryConnectionFilter.set({
      documentId: id as string, title: record?.identity.title ?? name.replace(/\.pdf$/i, ''),
      related: new Set([...graph.cites.get(id as string)?.map(({ to }) => to) ?? [], ...graph.citedBy.get(id as string)?.map(({ from }) => from) ?? []]),
    });
    window.dispatchEvent(new CustomEvent('lexipdf:open-desk'));
  },
};
