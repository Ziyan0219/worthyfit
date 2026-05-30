import { openDb } from "@worthyfit/db";

export const dynamic = "force-dynamic";

type SearchParams = { status?: string };

type JobRow = {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  last_error: string | null;
  cost_usd: number;
  request_id: string;
  created_at: string;
};

type CostRow = { kind: string; total_cost: number };

export default async function AdminJobsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { status } = await searchParams;

  const where = status ? "WHERE status = ?" : "";
  const params: string[] = status ? [status] : [];

  const jobs = openDb().$client
    .prepare(
      `SELECT id, kind, status, attempts, last_error, cost_usd, request_id, created_at
         FROM jobs ${where}
        ORDER BY created_at DESC
        LIMIT 200`,
    )
    .all(...params) as JobRow[];

  const costs = openDb().$client
    .prepare("SELECT kind, SUM(cost_usd) AS total_cost FROM jobs GROUP BY kind ORDER BY total_cost DESC")
    .all() as CostRow[];

  return (
    <main>
      <h1>Jobs</h1>
      <p>
        Filter:{" "}
        {["pending", "running", "completed", "failed", "dead"].map((s) => (
          <a key={s} href={`/admin/jobs?status=${s}`} style={{ marginRight: 8 }}>
            {s}
          </a>
        ))}
        <a href="/admin/jobs">all</a>
      </p>
      <section data-testid="cost-by-kind" style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {costs.map((c) => (
          <div key={c.kind} style={{ padding: 8, border: "1px solid #ddd", borderRadius: 4 }}>
            <strong>{c.kind}</strong> ${c.total_cost.toFixed(4)}
          </div>
        ))}
      </section>
      <table style={{ width: "100%", marginTop: 16, borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th align="left">kind</th>
            <th align="left">status</th>
            <th align="right">attempts</th>
            <th align="right">cost_usd</th>
            <th align="left">request_id</th>
            <th align="left">created_at</th>
            <th align="left">last_error</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((j) => (
            <tr key={j.id} style={{ borderTop: "1px solid #eee" }}>
              <td>
                <code>{j.kind}</code>
              </td>
              <td>{j.status}</td>
              <td align="right">{j.attempts}</td>
              <td align="right">{j.cost_usd.toFixed(4)}</td>
              <td>
                <a href={`/admin/audit?request_id=${j.request_id}`}>
                  <code>{j.request_id.slice(0, 8)}</code>
                </a>
              </td>
              <td>{j.created_at}</td>
              <td style={{ color: "crimson" }}>{j.last_error ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
