import type { z } from "zod";
import type { AiTier } from "@worthyfit/shared";

export type StepHandlerContext = {
  request_id: string;
  job_id?: string | null;
};

export type StepHandlerInput<I> = {
  input: I;
  ctx: StepHandlerContext;
};

export type StepResult<O> = {
  output: O;
  cost_usd: number;
};

export type StepDefinition<I, O> = {
  /** Unique step kind, e.g. "resume.parse". */
  kind: string;
  /** Zod schema for input — validated before handler runs. */
  inputSchema: z.ZodType<I>;
  /** Zod schema for output — validated after handler returns. */
  outputSchema: z.ZodType<O>;
  /**
   * Derive the idempotency key from validated input + handler context.
   * Must be deterministic given (input, ctx). The optional ctx parameter
   * exists so action-ledger steps (e.g. pipeline.event.log) can include
   * `request_id` in their key — making the cache de-dupe accidental retries
   * within one request without suppressing legitimate repeated user actions
   * across requests. Most steps ignore ctx.
   */
  idempotencyKey: (input: I, ctx?: StepHandlerContext) => string;
  /** Default tier hint for retry budgeting (not enforced at runner level). */
  tierHint?: AiTier;
  /** Max attempts override. Default 3. */
  maxAttempts?: number;
  /** The actual work. */
  handler: (args: StepHandlerInput<I>) => Promise<StepResult<O>>;
};
