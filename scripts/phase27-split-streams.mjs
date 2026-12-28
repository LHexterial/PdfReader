// python3 scripts/phase27-cid-sample.py --mixed | node scripts/phase27-split-streams.mjs
import { writeFile } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, decodePDFRawStream } from 'pdf-lib';

const doc = await PDFDocument.load(await buffer(process.stdin), { updateMetadata: false });
const { node } = doc.getPage(0);
const key = PDFName.of('Contents');
const first = node.get(key);
const operators = Buffer.from(decodePDFRawStream(node.Contents()).decode()).toString('ascii');
const start = operators.indexOf('/f-1-0 1 Tf');
const end = operators.indexOf('/f-0-1 1 Tf', start);
assert.ok(start > 0 && end > start && operators.slice(start, end).includes('(A)Tj'));
doc.context.assign(first, doc.context.flateStream(operators.slice(0, start)));
const rest = [operators.slice(start, end), operators.slice(end)].map(text => doc.context.register(doc.context.flateStream(text)));
node.set(key, doc.context.obj([first, ...rest]));
await writeFile(new URL('../reports/phase27/body/mixed-source.pdf', import.meta.url), await doc.save({ useObjectStreams: false }));
