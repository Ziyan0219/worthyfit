import { randomUUID } from "node:crypto";
import { z } from "zod";

export const RequestId = z.string().uuid();
export type RequestId = z.infer<typeof RequestId>;

export function newRequestId(): RequestId {
  return randomUUID();
}
