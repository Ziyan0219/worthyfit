import { NextResponse } from "next/server";
import { openDb } from "@worthyfit/db";
import { ensureRunnerStarted } from "../../../lib/runner";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export type JobStatus = {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  last_error: string | null;
};

export async function GET(req: Request) {
  await ensureRunnerStarted();

  const url = new URL(req.url);
  const requestId = url.searchParams.get("request_id");
  if (!requestId) {
    return NextResponse.json({ error: "request_id required" }, { status: 400 });
  }
  const rows = openDb().$client
    .prepare(
      `SELECT id, kind, status, attempts, last_error
         FROM jobs
        WHERE request_id = ?
        ORDER BY created_at ASC`,
    )
    .all(requestId) as JobStatus[];
  return NextResponse.json({ jobs: rows });
}
