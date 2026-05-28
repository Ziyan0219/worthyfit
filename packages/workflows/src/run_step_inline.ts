import { SchemaValidationError, WorthyfitError } from "@worthyfit/shared";
import { getStepResult, putStepResult, writeAuditLog } from "@worthyfit/db";
import type { StepRegistry } from "./registry.js";

export type RunStepInlineArgs<I = unknown> = {
  kind: string;
  input: I;
  request_id: string;
  job_id?: string | null;
};

export type RunStepInlineResult<O = unknown> = {
  output: O;
  cost_usd: number;
  from_cache: boolean;
  idempotency_key: string;
};

export async function runStepInline<I, O>(
  registry: StepRegistry,
  args: RunStepInlineArgs<I>,
): Promise<RunStepInlineResult<O>> {
  const def = registry.get(args.kind);

  // 1. Validate input through Zod.
  let validatedInput: unknown;
  try {
    validatedInput = def.inputSchema.parse(args.input);
  } catch (e: unknown) {
    throw new SchemaValidationError(
      `input schema_invalid for step ${args.kind}: ${(e as Error).message}`,
      undefined,
      { kind: args.kind },
    );
  }

  const ctx = { request_id: args.request_id, job_id: args.job_id ?? null };
  const idempotency_key = def.idempotencyKey(validatedInput as never, ctx);

  // 2. Cache hit → return prior output.
  const cached = await getStepResult(idempotency_key);
  if (cached) {
    return {
      output: cached.output as O,
      cost_usd: cached.cost_usd,
      from_cache: true,
      idempotency_key,
    };
  }

  // 3. Run handler.
  let raw: { output: unknown; cost_usd: number };
  try {
    raw = await def.handler({
      input: validatedInput,
      ctx,
    });
  } catch (e: unknown) {
    await writeAuditLog({
      actor: "workflow",
      action: `step.error:${args.kind}`,
      target_kind: "step",
      target_id: idempotency_key,
      payload: { message: (e as Error).message },
      request_id: args.request_id,
    });
    throw e instanceof WorthyfitError ? e : new WorthyfitError("generic_failure", (e as Error).message);
  }

  // 4. Validate output.
  let validatedOutput: O;
  try {
    validatedOutput = def.outputSchema.parse(raw.output) as O;
  } catch (e: unknown) {
    throw new SchemaValidationError(
      `output schema_invalid for step ${args.kind}: ${(e as Error).message}`,
      undefined,
      { kind: args.kind },
    );
  }

  // 5. Persist + audit.
  await putStepResult({
    idempotency_key,
    step_kind: args.kind,
    output: validatedOutput,
    cost_usd: raw.cost_usd,
    request_id: args.request_id,
  });
  await writeAuditLog({
    actor: "workflow",
    action: `step.run:${args.kind}`,
    target_kind: "step",
    target_id: idempotency_key,
    payload: { cost_usd: raw.cost_usd },
    request_id: args.request_id,
  });

  return { output: validatedOutput, cost_usd: raw.cost_usd, from_cache: false, idempotency_key };
}
