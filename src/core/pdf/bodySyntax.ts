import { decodePDFRawStream, PDFName, PDFRawStream } from 'pdf-lib';

const key = PDFName.of;
export type Reason = 'protected' | 'unsupported' | 'no-text' | 'not-unique' | 'missing-glyph' | 'overflow' | 'invalid';
export class Refusal extends Error {
  readonly reason: Reason;
  constructor(reason: Reason) { super(reason); this.reason = reason; }
}
export function requireValue(test: unknown, reason: Reason = 'unsupported'): asserts test {
  if (!test) throw new Refusal(reason);
}

export function plain(stream: unknown) {
  requireValue(stream instanceof PDFRawStream);
  requireValue(stream.dict.keys().every(k => ['/Length', '/Filter'].includes(k.toString())));
  const filter = stream.dict.get(key('Filter'));
  requireValue(!filter || ['/FlateDecode', '[ /FlateDecode ]'].includes(filter.toString()));
  const limit = 256 * 1024;
  const bytes = decodePDFRawStream(stream).getBytes(limit + 1);
  requireValue(bytes.length <= limit && bytes.every(b => b < 128));
  return new TextDecoder().decode(bytes);
}
