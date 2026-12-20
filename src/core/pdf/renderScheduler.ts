import { traceReading } from './readingTrace';

// A stable pane's visible pages remain at 0. A second prediction can
// still use the slot if no visible page is waiting for it.
export const PREDICTED = 0.5;
export const VISIBLE_AFTER_GAP = 0.75;
const SECOND_PREDICTION = 0.875;

interface RenderJob {
  // Diagnostics only. Negative numbers distinguish background warmup pages.
  tracePage?: number;
  pane?: string;
  getPriority: () => number;
  run: (signal: AbortSignal) => Promise<void>;
}

interface PendingJob extends RenderJob {
  id: number;
  controller: AbortController;
  status: 'queued' | 'running' | 'finished';
  resolve: () => void;
  reject: (error: unknown) => void;
}

export class PdfRenderScheduler {
  private readonly queue: PendingJob[] = [];
  private running = 0;
  private sequence = 0;
  private readonly forecasts = new Set<PendingJob>();

  constructor(private readonly maxConcurrent = 2) {}

  schedule(job: RenderJob) {
    let pending!: PendingJob;
    const promise = new Promise<void>((resolve, reject) => {
      pending = { ...job, id: ++this.sequence, controller: new AbortController(), status: 'queued', resolve, reject };
    });
    traceReading('slot-queue', job.tracePage, pending.id);
    this.queue.push(pending);
    this.drain();
    return { promise, cancel: () => this.cancel(pending) };
  }

  private drain() {
    while (this.running < this.maxConcurrent && this.queue.length) {
      let next = 0;
      let priority = Infinity;
      let forecast = false;
      let demoted = false;
      for (let index = 0; index < this.queue.length; index++) {
        const pending = this.queue[index];
        const raw = pending.getPriority();
        let candidate = raw;
        if (raw === PREDICTED && pending.pane !== undefined) {
          for (const active of this.forecasts) {
            if (active.pane === pending.pane) candidate = SECOND_PREDICTION;
          }
        }
        if (candidate !== raw) demoted = true;
        if (candidate < priority) {
          next = index;
          priority = candidate;
          forecast = raw === PREDICTED;
        }
      }
      const [job] = this.queue.splice(next, 1);
      if (forecast) this.forecasts.add(job);
      if (demoted && priority === VISIBLE_AFTER_GAP) traceReading('slot-yield', job.tracePage, job.id);
      job.status = 'running';
      this.running++;
      traceReading('slot-start', job.tracePage, job.id);
      void this.run(job);
    }
  }

  private async run(job: PendingJob) {
    try {
      await job.run(job.controller.signal);
      job.resolve();
    } catch (error) {
      job.reject(error);
    } finally {
      if (job.status === 'running') {
        job.status = 'finished';
        traceReading('slot-end', job.tracePage, job.id);
        this.forecasts.delete(job);
        this.running--;
        this.drain();
      }
    }
  }

  private cancel(job: PendingJob) {
    const { status } = job;
    if (status === 'finished') return;
    job.status = 'finished';
    traceReading('slot-cancel', job.tracePage, job.id);
    const error = new Error('PDF render cancelled');
    error.name = 'AbortException';
    job.reject(error);
    if (status === 'queued') {
      this.queue.splice(this.queue.indexOf(job), 1);
    } else {
      this.forecasts.delete(job);
      job.controller.abort(error);
      this.running--;
      this.drain();
    }
  }
}

const pdfRenderScheduler = new PdfRenderScheduler();
export default pdfRenderScheduler;
