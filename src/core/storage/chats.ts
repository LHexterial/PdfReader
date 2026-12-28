import { cleanSizes } from '../assistant/usage';
import type { Exchange } from '../assistant/chat';
import type { Source } from '../assistant/document';
import { getDatabase } from './db';

export interface SavedChat {
  documentId: string;
  drafts: string[];
  messages: Exchange[][];
}

function cleanSource(source: Source): Source {
  const { page, rect, text, rotation } = source;
  if (!Number.isInteger(page) || page < 1 || typeof text !== 'string') throw new Error('Invalid source');
  const bounds = rect && [rect.x, rect.y, rect.width, rect.height].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
    ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : undefined;
  return { page, text, rect: bounds, rotation: typeof rotation === 'number' && [0, 90, 180, 270].includes(rotation) ? rotation : undefined };
}

// Never persist credentials, tool payloads or image bytes, even in a manual export.
export function sanitizeChats(raw: unknown): SavedChat[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row: SavedChat) => {
    try {
      const { documentId, drafts, messages } = row;
      if (typeof documentId !== 'string' || !Array.isArray(drafts) || !drafts.length
        || drafts.some(s => typeof s !== 'string') || drafts.length !== messages.length) return [];
      return [{ documentId, drafts, messages: messages.map(turns => turns.map(({ question, answer, state, sources, attachment, read, suggestion, messageId, truncated, sizes, sheet }) => {
        if (typeof question !== 'string' || typeof answer !== 'string') throw new Error('Invalid exchange');
        return { question, answer, ...(sizes && { sizes: cleanSizes(sizes) }), ...(truncated === true && { truncated }), ...(typeof sheet === 'string' && { sheet }), state: state === 'complete' || state === 'error' ? state : 'stopped' as const,
          messageId: typeof messageId === 'string' ? messageId : undefined,
          suggestion: typeof suggestion === 'string' ? suggestion : undefined,
          sources: sources?.map(cleanSource), read: read === true, attachment: attachment && cleanSource(attachment) };
      })) }];
    } catch { return []; }
  });
}

const stores = ['conversations', 'conversationMessages'] as const;
export async function loadChats(id?: string) {
  const tx = (await getDatabase()).transaction(stores);
  const metadata = tx.objectStore('conversations');
  const rows = id === undefined ? await metadata.getAll() : [await metadata.get(id)];
  return sanitizeChats(await Promise.all(rows.map(async row => row && ({
    ...row, messages: await tx.objectStore('conversationMessages').get(row.documentId),
  }))));
}

export async function saveChats(rows: SavedChat[], mode: 'merge' | 'replace' | 'update') {
  const tx = (await getDatabase()).transaction([...stores, 'documents'] as const, 'readwrite');
  const metadata = tx.objectStore('conversations');
  const messages = tx.objectStore('conversationMessages');
  if (mode === 'replace') await Promise.all([metadata.clear(), messages.clear()]);
  for (const row of sanitizeChats(rows)) {
    const { documentId, drafts } = row;
    if (mode === 'update' && !await tx.objectStore('documents').getKey(documentId)) continue;
    if (mode === 'merge' && await metadata.get(documentId)) continue;
    await Promise.all([metadata.put({ documentId, drafts }), messages.put(row.messages, documentId)]);
  }
  await tx.done;
}
