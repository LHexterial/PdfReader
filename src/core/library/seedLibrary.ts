import { localDayKey } from '../reading/session';
import { annotationStorage, collectionsStorage, readerStorage, readingStatsStorage } from '../storage/db';
import type { AnnotationRecord, PdfDocumentMeta, ReadingSession } from '../../types';
import { annotationColorOptions } from '../pdf/annotationStyles';

// Evidence toolkit for a clean development profile. No blobs or network requests.
export async function seedLibrary(count: number) {
  if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Invalid document count');
  const now = Date.now();
  const collections = await collectionsStorage.get();
  const ids = ['Rivers', 'Estuaries', 'Field notes'].map((name, order) => {
    const id = 'c_p29sample' + order;
    collections[id] ??= { id, name, order, createdAt: now, updatedAt: now };
    return id;
  });
  const documents: PdfDocumentMeta[] = [];
  const annotations: AnnotationRecord[] = [];
  const sessions: ReadingSession[] = [];
  for (let i = 0; i < count; i++) {
    const id = 'sample-29-' + i;
    const numPages = 4 + i * 37 % 480;
    const lastPage = Math.max(1, Math.ceil(numPages * (i * 13 % 101) / 100));
    const date = new Date(now);
    date.setDate(date.getDate() - i * 73 % 367);
    date.setHours(10, 0, 0, 0);
    if (+date > now) date.setDate(date.getDate() - 1);
    const startedAt = +date;
    const seconds = 60 * (1 + i * 19 % 110);
    const endedAt = startedAt + seconds * 1000;
    const name = ['River delta survey', '海岸观察记录', 'Mapping tidal marshes', 'Wintering birds'][i % 4] + ' ' + (i + 1) + '.pdf';
    documents.push({ id, name, numPages, lastPage, size: 1024 * numPages, lastOpenedAt: endedAt,
      pinned: i % 13 === 0, pinnedAt: startedAt, collections: [ids[i % ids.length]], collectionsUpdatedAt: startedAt });
    const notes = i % 7;
    for (let j = 0; j < notes; j++) {
      annotations.push({ id: id + '-' + j, documentId: id, pageNumber: 1, kind: 'highlight',
        color: annotationColorOptions[(i + j) % annotationColorOptions.length],
        rects: [{ x: .1, y: .1 + .05 * j, width: .4, height: .02 }], quote: name, comment: '',
        createdAt: startedAt, updatedAt: startedAt });
    }
    const pages = Math.min(lastPage, 12);
    sessions.push({ id, documentId: id, documentName: name, startedAt, endedAt,
      activeSeconds: seconds, pagesVisited: pages, annotationsCreated: notes, wordsSaved: [],
      byDay: { [localDayKey(startedAt)]: { seconds, pages } } });
  }
  await collectionsStorage.put(collections);
  await readerStorage.mergeDocuments(documents);
  await annotationStorage.saveMany(annotations);
  await readingStatsStorage.addSessions(sessions.slice(0, 200));
}
