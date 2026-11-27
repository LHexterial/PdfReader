interface RenderJob {
  getPriority: () => number;
  run: (signal: AbortSignal) => Promise<void>;
}

interface PendingJob extends RenderJob {
  controller: AbortController;
  status: 'queued' | 'running' | 'finished';
  resolve: () => void;
  reject: (error: unknown) => void;
}

export class PdfRenderScheduler {
  private readonly queue: PendingJob[] = [];
  private running = 0;

  constructor(private readonly maxConcurrent = 2) {}

  schedule(job: RenderJob) {
    let pending!: PendingJob;
    const promise = new Promise<void>((resolve, reject) => {
      pending = { ...job, controller: new AbortController(), status: 'queued', resolve, reject };
    });
    this.queue.push(pending);
    this.drain();
    return { promise, cancel: () => this.cancel(pending) };
  }

  private drain() {
    while (this.running < this.maxConcurrent && this.queue.length) {
      let next = 0;
      let priority = this.queue.length > 1 ? this.queue[0].getPriority() : 0;
      for (let index = 1; index < this.queue.length; index++) {
        const candidate = this.queue[index].getPriority();
        if (candidate < priority) {
          next = index;
          priority = candidate;
        }
      }
      const [job] = this.queue.splice(next, 1);
      job.status = 'running';
      this.running++;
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
        this.running--;
        this.drain();
      }
    }
  }

  private cancel(job: PendingJob) {
    const { status } = job;
    if (status === 'finished') return;
    job.status = 'finished';
    const error = new Error('PDF render cancelled');
    error.name = 'AbortException';
    job.reject(error);
    if (status === 'queued') {
      this.queue.splice(this.queue.indexOf(job), 1);
    } else {
      job.controller.abort(error);
      this.running--;
      this.drain();
    }
  }
}

const pdfRenderScheduler = new PdfRenderScheduler();
export default pdfRenderScheduler;
