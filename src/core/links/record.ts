import type { PaperLinksRecord } from '../phase29Contracts';

const MAX_BYTES = 48 * 1024;
const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;

// Start with the empty JSON array and add each entry plus its comma. Count UTF-8 bytes,
// including escaped characters, without serializing the entire prefix after every entry.
export function cappedRecord(record: PaperLinksRecord): PaperLinksRecord {
  const result: PaperLinksRecord = { ...record, refs: [] };
  let size = bytes(result);
  if (size > MAX_BYTES) throw new RangeError('paper-links-cap');
  for (const ref of record.refs) {
    if (result.refs.length === 400) break;
    size += bytes(ref) + (result.refs.length ? 1 : 0);
    if (size > MAX_BYTES) break;
    result.refs.push(ref);
  }
  return result;
}
