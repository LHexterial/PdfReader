// Optional in-memory diagnostics installed by the local reading benchmark.
export function traceReading(event: string, page?: number, value?: number) {
  (globalThis as typeof globalThis & {
    __readingTrace?: (event: string, page?: number, value?: number) => void;
  }).__readingTrace?.(event, page, value);
}

export async function timeOpening<T>(event: string, work: () => Promise<T>) {
  const start = performance.now();
  try {
    return await work();
  } finally {
    traceReading(event, undefined, performance.now() - start);
  }
}
