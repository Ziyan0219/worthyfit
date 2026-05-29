import { claimNextJob, recoverStaleJobs, openDb } from "@worthyfit/db";
import { runStepInline } from "./run_step_inline.js";
import type { StepRegistry } from "./registry.js";

/** Backoff schedule per spec §4.1: 5s, 30s, 2m, 10m. */
const BACKOFF_MS = [5_000, 30_000, 120_000, 600_000] as const;

export type WorkflowRunnerOptions = {
  registry: StepRegistry;
  worker_id: string;
  lock_for_ms: number;
};

export type RunOnceResult = {
  ran: boolean;
  job_id?: string;
  status?: "completed" | "failed_retry" | "dead";
};

export class WorkflowRunner {
  private interval: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly opts: WorkflowRunnerOptions) {}

  /** Reset stale 'running' rows whose locks expired. Call on process startup. */
  async recoverOnStartup(): Promise<number> {
    return recoverStaleJobs();
  }

  /** Start a setInterval-driven tick loop. */
  start(tickMs = 2000): void {
    if (this.interval) return;
    this.interval = setInterval(() => {
      void this.runOnce().catch(() => {});
    }, tickMs);
  }

  /** Stop the tick loop. */
  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  /** Process at most one claimed job and return whether we ran anything. */
  async runOnce(): Promise<RunOnceResult> {
    const job = await claimNextJob({
      worker_id: this.opts.worker_id,
      lock_for_ms: this.opts.lock_for_ms,
    });
    if (!job) return { ran: false };

    const def = this.opts.registry.has(job.kind) ? this.opts.registry.get(job.kind) : null;
    if (!def) {
      this.markFailed(job.id, `no step registered for kind=${job.kind}`, job.attempts, job.max_attempts);
      return { ran: true, job_id: job.id, status: "failed_retry" };
    }

    let input: unknown;
    try {
      input = JSON.parse(job.input_json);
    } catch (e) {
      this.markDead(job.id, `input_json parse failure: ${(e as Error).message}`);
      return { ran: true, job_id: job.id, status: "dead" };
    }

    try {
      const r = await runStepInline(this.opts.registry, {
        kind: job.kind,
        input,
        request_id: job.request_id,
        job_id: job.id,
      });
      openDb().$client.prepare(`
        UPDATE jobs SET status='completed', completed_at=@now, cost_usd=cost_usd + @cost,
                        last_error=NULL, next_attempt_at=NULL,
                        locked_at=NULL, locked_until=NULL, worker_id=NULL
        WHERE id=@id
      `).run({ id: job.id, now: new Date().toISOString(), cost: r.cost_usd });
      return { ran: true, job_id: job.id, status: "completed" };
    } catch (e: unknown) {
      const message = (e as Error).message ?? String(e);
      const maxAttempts = def.maxAttempts ?? job.max_attempts;
      if (job.attempts >= maxAttempts) {
        this.markDead(job.id, message);
        return { ran: true, job_id: job.id, status: "dead" };
      }
      this.markFailed(job.id, message, job.attempts, maxAttempts);
      return { ran: true, job_id: job.id, status: "failed_retry" };
    }
  }

  private markFailed(jobId: string, error: string, attempts: number, maxAttempts: number): void {
    const idx = Math.min(Math.max(0, attempts - 1), BACKOFF_MS.length - 1);
    const backoff = BACKOFF_MS[idx] ?? BACKOFF_MS[BACKOFF_MS.length - 1] ?? 5_000;
    const next = new Date(Date.now() + backoff).toISOString();
    openDb().$client.prepare(`
      UPDATE jobs SET status='pending', next_attempt_at=@next,
                      last_error=@error, max_attempts=@max,
                      locked_at=NULL, locked_until=NULL, worker_id=NULL
      WHERE id=@id
    `).run({ id: jobId, next, error: error.slice(0, 2000), max: maxAttempts });
  }

  private markDead(jobId: string, error: string): void {
    openDb().$client.prepare(`
      UPDATE jobs SET status='dead', last_error=@error, completed_at=@now,
                      locked_at=NULL, locked_until=NULL, worker_id=NULL
      WHERE id=@id
    `).run({ id: jobId, error: error.slice(0, 2000), now: new Date().toISOString() });
  }
}
