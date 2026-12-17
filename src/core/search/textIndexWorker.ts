export {};
// Reuse Vite's shared ESM codec, including the already cached Intl.Segmenter fallback.
type Codec = typeof import('./textIndex');

type Request = { job: number } & (
  { type: 'index-page'; page: number; text: string; codecUrl: string } | { type: 'finish'; count?: number } | { type: 'abort' }
);

let current: { job: number; buffer: Promise<ReturnType<Codec['createPageBuffer']>> } | undefined;

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const { job } = data;
  if (data.type === 'abort') {
    if (current?.job === job) current = undefined;
    self.postMessage({ type: 'aborted', job });
    return;
  }
  try {
    if (data.type === 'index-page') {
      if (current?.job !== job) {
        const codec: Promise<Codec> = import(/* @vite-ignore */ data.codecUrl);
        current = { job, buffer: codec.then(module => module.createPageBuffer()) };
      }
      const active = current;
      const buffer = await active.buffer;
      if (current !== active) return;
      buffer.add(data.page, data.text);
      self.postMessage({ type: 'page-done', job, page: data.page });
    } else if (current?.job === job) {
      const active = current;
      const result = await (await active.buffer).finish(data.count);
      if (current === active) self.postMessage({ type: 'finished', job, ...result }, {
        transfer: [result.postings.buffer, result.pageLengths.buffer],
      });
    }
  } catch {
    self.postMessage({ type: 'error', job });
  }
};
