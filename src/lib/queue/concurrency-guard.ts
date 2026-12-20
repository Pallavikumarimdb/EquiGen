export class ConcurrencyCapacityError extends Error {
  readonly statusCode = 503;
  readonly retryAfterSeconds: number;

  constructor(name: string, retryAfterSeconds = 15) {
    super(`Service busy: ${name} queue is at capacity. Please retry shortly.`);
    this.name = "ConcurrencyCapacityError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Bounded in-process semaphore + queue for CPU/memory-intensive operations
 * (Puppeteer PDF generation, OCR, multi-agent orchestration) so burst traffic
 * fails fast with 503 backpressure instead of OOM-crashing the Node process.
 */
export class ConcurrencyLimiter {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(
    private readonly name: string,
    private readonly maxConcurrent: number,
    private readonly maxQueued: number,
  ) {}

  getStats(): { active: number; queued: number; maxConcurrent: number; maxQueued: number } {
    return {
      active: this.active,
      queued: this.queue.length,
      maxConcurrent: this.maxConcurrent,
      maxQueued: this.maxQueued,
    };
  }

  hasCapacity(): boolean {
    return this.active < this.maxConcurrent || this.queue.length < this.maxQueued;
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      if (this.queue.length >= this.maxQueued) {
        throw new ConcurrencyCapacityError(this.name);
      }
      await new Promise<void>((resolve) => {
        this.queue.push(resolve);
      });
    }

    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

const globalForLimiters = globalThis as unknown as {
  pdfRenderLimiter?: ConcurrencyLimiter;
  orchestrationLimiter?: ConcurrencyLimiter;
};

export const pdfRenderLimiter =
  globalForLimiters.pdfRenderLimiter ??
  new ConcurrencyLimiter("PDF Renderer", 3, 12);

export const orchestrationLimiter =
  globalForLimiters.orchestrationLimiter ??
  new ConcurrencyLimiter("Research Orchestrator", 5, 25);

if (process.env.NODE_ENV !== "production") {
  globalForLimiters.pdfRenderLimiter = pdfRenderLimiter;
  globalForLimiters.orchestrationLimiter = orchestrationLimiter;
}
