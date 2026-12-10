/**
 * A small in-memory job queue: a fixed number of workers, retries with a
 * growing delay, and a dead letter queue for jobs that keep failing.
 *
 * In memory on purpose: one run lives in one process, so there is nothing to
 * resume after a crash yet. Move it to SQLite when runs need to survive one.
 */

/** One attempt of a job; the attempt number starts from 1. */
export type JobFn<T> = (attempt: number) => Promise<T>;

export type QueueEvent =
  | { type: "job_queued"; jobId: string }
  | { type: "job_started"; jobId: string; attempt: number }
  | { type: "job_failed"; jobId: string; attempt: number; error: string; willRetry: boolean }
  | { type: "job_done"; jobId: string; attempt: number }
  | { type: "job_dead"; jobId: string; attempts: number; error: string };

export interface DeadLetter {
  jobId: string;
  attempts: number;
  /** The error of the last attempt. */
  error: string;
}

export class DeadLetterError extends Error {
  // A plain field, not a constructor parameter property: Node runs this file
  // by stripping types, and parameter properties are not just types.
  readonly letter: DeadLetter;

  constructor(letter: DeadLetter) {
    super(`Job ${letter.jobId} failed ${letter.attempts} times: ${letter.error}`);
    this.name = "DeadLetterError";
    this.letter = letter;
  }
}

export interface QueueOptions {
  /** How many jobs run at the same time (the workers). */
  concurrency: number;
  /** Attempts per job, the first one included. */
  maxAttempts: number;
  /** Delay before retrying after the given failed attempt. */
  retryDelayMs: (attempt: number) => number;
  onEvent?: (event: QueueEvent) => void;
  /** Injectable so tests need not wait. */
  sleep?: (ms: number) => Promise<void>;
}

/** 1 s, 2 s, 4 s, … at most 30 s. */
export const exponentialBackoff = (attempt: number) => Math.min(1000 * 2 ** (attempt - 1), 30_000);

export function createQueue(opts: QueueOptions) {
  const emit = opts.onEvent ?? (() => {});
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const waiting: (() => void)[] = [];
  const ids = new Set<string>();
  const dead: DeadLetter[] = [];
  let running = 0;

  /** Takes a worker slot, waiting for a free one if all are busy. */
  async function acquire() {
    if (running < opts.concurrency) {
      running++;
      return;
    }
    // release() hands its slot straight over, so `running` stays the same.
    await new Promise<void>((resolve) => waiting.push(resolve));
  }

  function release() {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }

  async function execute<T>(jobId: string, fn: JobFn<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      await acquire();
      emit({ type: "job_started", jobId, attempt });
      try {
        const result = await fn(attempt);
        emit({ type: "job_done", jobId, attempt });
        return result;
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        const willRetry = attempt < opts.maxAttempts;
        emit({ type: "job_failed", jobId, attempt, error, willRetry });
        if (!willRetry) {
          const letter = { jobId, attempts: attempt, error };
          dead.push(letter);
          emit({ type: "job_dead", ...letter });
          throw new DeadLetterError(letter);
        }
      } finally {
        // The slot is free while the job waits for its retry.
        release();
      }
      await sleep(opts.retryDelayMs(attempt));
    }
  }

  return {
    /** Queues a job; resolves with its result or rejects with a DeadLetterError. */
    add<T>(jobId: string, fn: JobFn<T>): Promise<T> {
      if (ids.has(jobId)) throw new Error(`Job id ${jobId} is already in use.`);
      ids.add(jobId);
      emit({ type: "job_queued", jobId });
      return execute(jobId, fn);
    },

    deadLetters(): DeadLetter[] {
      return [...dead];
    },
  };
}

export type Queue = ReturnType<typeof createQueue>;
