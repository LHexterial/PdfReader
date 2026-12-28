import { reviseBodyCopy } from '../core/pdf/bodyRevision';

self.onmessage = async ({ data }) => {
  const result = await reviseBodyCopy(data.bytes, 1, data.original, data.replacement);
  self.postMessage(result, { transfer: result.kind === 'copy' ? [result.bytes.buffer] : [] });
};
