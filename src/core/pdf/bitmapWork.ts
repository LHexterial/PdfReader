import { traceReading } from './readingTrace';

// Cache population is optional. Never queue references to stale foreground
// canvases while waiting for the browser to finish copying older pages.
export class BitmapWork {
  private copying = 0;
  private pending = 0;
  private scratch = 0;

  constructor(private readonly byteLimit: () => number) {}

  reserve(kind: 'scratch' | 'pending', bytes: number) {
    if (bytes <= 0 || !Number.isSafeInteger(bytes)
      || this.pending + this.scratch + bytes > this.byteLimit()
      || (kind === 'pending' && this.copying >= 2)) return;
    if (kind === 'pending') this.copying++;
    this[kind] += bytes;
    traceReading(kind, undefined, this[kind]);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (kind === 'pending') this.copying--;
      this[kind] -= bytes;
      traceReading(kind, undefined, this[kind]);
    };
  }

  async copy(canvas: HTMLCanvasElement) {
    const release = this.reserve('pending', canvas.width * canvas.height * 4);
    if (!release) return;
    try {
      return await createImageBitmap(canvas);
    } finally {
      release();
    }
  }
}
