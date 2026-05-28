import { openDb } from "@worthyfit/db";

export const dynamic = "force-dynamic";

type SearchParams = { request_id?: string };

type Row = {
  source: string;
  kind: string;
  detail: string;
  created_at: string;
  request_id: string;
};

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { request_id } = await searchParams;

  const db = openDb();
  const events: Row[] = [];

  if (request_id) {
    events.push(
      ...(db.$client
        .prepare(
          `SELECT 'job' AS source, kind, status AS detail, created_at, request_id
             FROM jobs WHERE request_id = ?`,
        )
        .all(request_id) as Row[]),
      ...(db.$client
        .prepare(
          `SELECT 'ai' AS source, purpose AS kind, model AS detail, created_at, request_id
             FROM ai_invocations WHERE request_id = ?`,
        )
        .all(request_id) as Row[]),
      ...(db.$client
        .prepare(
          `SELECT 'pipeline_event' AS source, kind, opportunity_id AS detail, created_at, request_id
             FROM pipeline_events WHERE request_id = ?`,
        )
        .all(request_id) as Row[]),
      ...(db.$client
        .prepare(
          `SELECT 'audit_log' AS source, action AS kind, target_id AS detail, created_at, request_id
             FROM audit_logs WHERE request_id = ?`,
        )
        .all(request_id) as Row[]),
    );
    events.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  return (
    <main>
      <h1>Audit</h1>
      <p>
        Filter by <code>?request_id=…</code>. Click a row in /admin/jobs to come here.
      </p>
      {request_id ? (
        <p data-testid="audit-request">
          request_id: <code>{request_id}</code>
        </p>
      ) : (
        <p>No request_id selected.</p>
      )}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12 }}>
        <thead>
          <tr>
            <th align="left">created_at</th>
            <th align="left">source</th>
            <th align="left">kind</th>
            <th align="left">detail</th>
          </tr>
        </thead>
        <tbody>
          {events.map((e, i) => (
            <tr key={i} style={{ borderTop: "1px solid #eee" }}>
              <td>{e.created_at}</td>
              <td>
                <code>{e.source}</code>
              </td>
              <td>{e.kind}</td>
              <td>
                <code>{e.detail}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
