import { randomUUID } from "node:crypto";
import { openDb } from "./client.js";

export type AuditInput = {
  actor: "user" | "workflow" | "agent";
  action: string;
  target_kind: string;
  target_id: string;
  payload: unknown;
  request_id: string;
};

export async function writeAuditLog(i: AuditInput): Promise<{ id: string }> {
  const id = randomUUID();
  openDb().$client.prepare(`
    INSERT INTO audit_logs
      (id, actor, action, target_kind, target_id, payload_json, request_id, created_at)
    VALUES (@id, @actor, @action, @target_kind, @target_id, @payload, @request_id, @created_at)
  `).run({
    id,
    actor: i.actor,
    action: i.action,
    target_kind: i.target_kind,
    target_id: i.target_id,
    payload: JSON.stringify(i.payload),
    request_id: i.request_id,
    created_at: new Date().toISOString(),
  });
  return { id };
}
