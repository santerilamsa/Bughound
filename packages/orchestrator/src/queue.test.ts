import { describe, expect, test } from "vitest";
import { createQueue, DeadLetterError, type QueueEvent } from "./queue.ts";

const noWait = () => 0;

describe("queue", () => {
  test("runs a job and returns its result", async () => {
    const queue = createQueue({ concurrency: 1, maxAttempts: 1, retryDelayMs: noWait });
    expect(await queue.add("a", async () => 42)).toBe(42);
  });

  test("never runs more jobs at once than the concurrency allows", async () => {
    const queue = createQueue({ concurrency: 2, maxAttempts: 1, retryDelayMs: noWait });
    let running = 0;
    let peak = 0;
    const job = async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
    };
    await Promise.all(["a", "b", "c", "d", "e"].map((id) => queue.add(id, job)));
    expect(peak).toBe(2);
  });

  test("retries a failing job and reports every attempt", async () => {
    const events: QueueEvent[] = [];
    const queue = createQueue({ concurrency: 1, maxAttempts: 3, retryDelayMs: noWait, onEvent: (e) => events.push(e) });
    let calls = 0;
    const result = await queue.add("flaky", async (attempt) => {
      calls++;
      if (attempt < 3) throw new Error(`crash ${attempt}`);
      return "ok";
    });
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(events.map((e) => e.type)).toEqual([
      "job_queued",
      "job_started",
      "job_failed",
      "job_started",
      "job_failed",
      "job_started",
      "job_done",
    ]);
    expect(events[2]).toMatchObject({ jobId: "flaky", attempt: 1, error: "crash 1", willRetry: true });
  });

  test("waits longer before each retry", async () => {
    const waits: number[] = [];
    const queue = createQueue({
      concurrency: 1,
      maxAttempts: 3,
      retryDelayMs: (attempt) => attempt * 10,
      sleep: async (ms) => void waits.push(ms),
    });
    await queue.add("flaky", async (attempt) => {
      if (attempt < 3) throw new Error("crash");
    });
    expect(waits).toEqual([10, 20]);
  });

  test("a job that keeps failing goes to the dead letter queue", async () => {
    const queue = createQueue({ concurrency: 1, maxAttempts: 2, retryDelayMs: noWait });
    const failing = queue.add("broken", async () => {
      throw new Error("always");
    });
    await expect(failing).rejects.toBeInstanceOf(DeadLetterError);
    expect(queue.deadLetters()).toEqual([{ jobId: "broken", attempts: 2, error: "always" }]);
  });

  test("a dead job does not stop the others", async () => {
    const queue = createQueue({ concurrency: 1, maxAttempts: 1, retryDelayMs: noWait });
    const results = await Promise.allSettled([
      queue.add("bad", async () => {
        throw new Error("x");
      }),
      queue.add("good", async () => "ok"),
    ]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
  });

  test("job ids must be unique", async () => {
    const queue = createQueue({ concurrency: 1, maxAttempts: 1, retryDelayMs: noWait });
    await queue.add("a", async () => 1);
    expect(() => queue.add("a", async () => 2)).toThrow(/a/);
  });
});
