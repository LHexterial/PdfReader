import type { LinksRequest, LinksResponse, Connection } from '../phase29Contracts';
import { matchConnections } from './match';
import { extractRecord } from './references';

function pairs(map: ReadonlyMap<string, readonly Connection[]>): [string, Connection[]][] {
  return Array.from(map, ([id, edges]) => [id, [...edges]]);
}

self.onmessage = ({ data }: MessageEvent<LinksRequest>) => {
  let response: LinksResponse;
  if (data.kind === 'extract') {
    response = { kind: 'extracted', record: extractRecord(data) };
  } else {
    const { cites, citedBy, builtAt } = matchConnections(data.records);
    response = { kind: 'matched', graph: { cites: pairs(cites), citedBy: pairs(citedBy), builtAt } };
  }
  self.postMessage(response);
};
