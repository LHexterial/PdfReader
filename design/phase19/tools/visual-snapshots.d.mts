export interface SnapshotEntry {
  id: string;
  file: string;
  state: string;
  theme: string;
  width: number;
  height: number;
  locale: 'en' | 'zh-CN';
  motion: 'system' | 'reduced';
}

interface ReviewOptions {
  title?: string;
  previous?: { label: string; path: string; files: Iterable<string> };
}

interface BidiClient {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
}

export function buildSnapshotMatrix(): SnapshotEntry[];
export function renderReviewHtml(entries: readonly SnapshotEntry[], options?: ReviewOptions): string;
export function createBidiClient(socket: Pick<WebSocket, 'addEventListener' | 'send'>, timeout?: number): BidiClient;
export function evaluate(bidi: BidiClient, context: string, expression: string): Promise<unknown>;
export function runVisualSnapshots(args: string[]): Promise<void>;
