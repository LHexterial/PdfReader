import type { LinksRequest, LinksResponse, Connection, PaperLinksRecord } from '../phase29Contracts';
import { matchConnections } from './match';
import { extractRecord } from './references';

function pairs(map: ReadonlyMap<string, readonly Connection[]>): [string, Connection[]][] {
  return Array.from(map, ([id, edges]) => [id, [...edges]]);
}

const waiting: PaperLinksRecord[] = [];

self.onmessage = ({ data }: MessageEvent<LinksRequest>) => {
  if (data.kind === 'records') {
    waiting.push(...data.records);
    return;
  }
  let response: LinksResponse;
  if (data.kind === 'extract') {
    response = { kind: 'extracted', record: extractRecord(data) };
  } else {
    const { cites, citedBy, builtAt } = matchConnections(waiting.splice(0).concat(data.records));
    response = { kind: 'matched', graph: { cites: pairs(cites), citedBy: pairs(citedBy), builtAt } };
  }
  self.postMessage(response);
};
