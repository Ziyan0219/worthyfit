"use client";

import { useEffect, useState } from "react";
import type { JobStatus } from "../api/jobs/route";

const TERMINAL = new Set(["completed", "dead", "failed"]);

export function ParseStatus({
  profileId,
  requestId,
}: {
  profileId: string;
  requestId: string;
}) {
  const [jobs, setJobs] = useState<JobStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function tick() {
      try {
        const res = await fetch(`/api/jobs?request_id=${encodeURIComponent(requestId)}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`status ${res.status}`);
        const body = (await res.json()) as { jobs: JobStatus[] };
        if (cancelled) return;
        setJobs(body.jobs);
        const allCompleted = body.jobs.length > 0 && body.jobs.every((j) => j.status === "completed");
        const allTerminal = body.jobs.length > 0 && body.jobs.every((j) => TERMINAL.has(j.status));
        if (allCompleted) {
          // Reload server-rendered page so the asset-review section renders
          // from fresh profile_assets data.
          window.location.reload();
          return;
        }
        if (allTerminal) return;
        timer = setTimeout(tick, 1500);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "polling failed");
        timer = setTimeout(tick, 5000);
      }
    }
    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [requestId]);

  if (error && !jobs) {
    return <p role="alert">Could not fetch parse progress: {error}</p>;
  }

  return (
    <section data-testid="parse-status">
      <p>Parsing your resume…</p>
      <ul data-testid="parse-jobs">
        {(jobs ?? []).map((j) => (
          <li key={j.id} data-job-kind={j.kind} data-job-status={j.status}>
            <code>{j.kind}</code> — {j.status}
            {j.last_error && (
              <span style={{ color: "crimson" }}> · {j.last_error}</span>
            )}
          </li>
        ))}
      </ul>
      <p style={{ fontSize: 12, color: "#888" }}>
        profile {profileId} · request {requestId}
      </p>
    </section>
  );
}
