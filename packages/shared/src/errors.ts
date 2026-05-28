export type ErrorCode =
  | "generic_failure"
  | "schema_invalid"
  | "pii_leak_blocked"
  | "api_failed"
  | "rate_limited"
  | "timeout"
  | "dealbreaker"
  | "not_found"
  | "conflict"
  | "missing_evidence";

export class WorthyfitError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;
  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "WorthyfitError";
    this.code = code;
    this.details = details;
  }
}

export class SchemaValidationError extends WorthyfitError {
  readonly errorField: string | undefined;
  constructor(message: string, errorField?: string, details?: Record<string, unknown>) {
    super("schema_invalid", message, details);
    this.name = "SchemaValidationError";
    this.errorField = errorField;
  }
}

export class PiiLeakError extends WorthyfitError {
  readonly leakedField: string | undefined;
  constructor(message: string, leakedField?: string) {
    super("pii_leak_blocked", message, { leakedField });
    this.name = "PiiLeakError";
    this.leakedField = leakedField;
  }
}

export class AiProviderError extends WorthyfitError {
  constructor(
    code: Extract<ErrorCode, "api_failed" | "rate_limited" | "timeout">,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(code, message, details);
    this.name = "AiProviderError";
  }
}

export class DealbreakerError extends WorthyfitError {
  constructor(reason: string) {
    super("dealbreaker", `Dealbreaker: ${reason}`, { reason });
    this.name = "DealbreakerError";
  }
}

export function toAuditPayload(e: unknown): Record<string, unknown> {
  if (e instanceof WorthyfitError) {
    return { code: e.code, message: e.message, details: e.details ?? null };
  }
  if (e instanceof Error) {
    return { code: "generic_failure", message: e.message };
  }
  return { code: "generic_failure", message: String(e) };
}
