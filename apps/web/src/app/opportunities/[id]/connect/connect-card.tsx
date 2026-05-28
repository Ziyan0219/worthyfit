"use client";

import { useState, useTransition } from "react";
import { draftOutreach, setOutreachStatus } from "./actions.js";

export type TargetView = {
  id: string;
  name: string;
  role_title: string | null;
  channel: "email" | "linkedin" | "unknown";
  relevance_reason: string;
  source_url: string | null;
  drafts: Array<{
    id: string;
    kind: "cold_email" | "linkedin_note" | "follow_up";
    subject: string;
    body: string;
    status: "draft" | "approved" | "discarded";
  }>;
};

export function ConnectCard({
  target,
  opportunityId,
}: {
  target: TargetView;
  opportunityId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [copyMsg, setCopyMsg] = useState<string | null>(null);

  function onDraft(kind: "cold_email" | "linkedin_note" | "follow_up") {
    startTransition(async () => {
      await draftOutreach({
        opportunity_id: opportunityId,
        target_id: target.id,
        kind,
      });
    });
  }

  async function copyBody(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyMsg("Copied");
      setTimeout(() => setCopyMsg(null), 1500);
    } catch {
      setCopyMsg("Could not copy");
    }
  }

  return (
    <article
      data-testid={`connect-card-${target.id}`}
      style={{ border: "1px solid #ddd", borderRadius: 6, padding: 12 }}
    >
      <header style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <strong>
          {target.name}
          {target.role_title ? ` · ${target.role_title}` : ""}
        </strong>
        <small style={{ color: "#666" }}>{target.channel}</small>
      </header>
      <p>{target.relevance_reason}</p>
      {target.source_url && (
        <a
          href={target.source_url}
          target="_blank"
          rel="noreferrer noopener"
          style={{ fontSize: 12 }}
        >
          {target.source_url}
        </a>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => onDraft("cold_email")}
          disabled={pending}
          data-testid={`draft-email-${target.id}`}
        >
          Draft cold email
        </button>
        <button
          type="button"
          onClick={() => onDraft("linkedin_note")}
          disabled={pending}
          data-testid={`draft-linkedin-${target.id}`}
        >
          Draft LinkedIn note
        </button>
      </div>

      {target.drafts.length > 0 && (
        <section style={{ marginTop: 12, display: "grid", gap: 8 }}>
          {target.drafts.map((d) => (
            <article
              key={d.id}
              data-testid={`draft-${d.id}`}
              data-draft-status={d.status}
              style={{
                background: d.status === "discarded" ? "#f5f5f5" : "#fff",
                border: "1px solid #eee",
                borderRadius: 4,
                padding: 8,
              }}
            >
              <header style={{ display: "flex", justifyContent: "space-between" }}>
                <strong>{d.kind}</strong>
                <small style={{ color: "#888" }}>{d.status}</small>
              </header>
              {d.subject && <p style={{ fontWeight: 600 }}>{d.subject}</p>}
              <pre
                style={{
                  whiteSpace: "pre-wrap",
                  fontFamily: "inherit",
                  margin: 0,
                }}
                data-testid={`draft-body-${d.id}`}
              >
                {d.body}
              </pre>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => copyBody(d.body)}
                  data-testid={`copy-${d.id}`}
                >
                  Copy
                </button>
                {d.status === "draft" && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(async () => {
                          await setOutreachStatus({
                            message_id: d.id,
                            status: "approved",
                            opportunity_id: opportunityId,
                          });
                        })
                      }
                      data-testid={`approve-${d.id}`}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(async () => {
                          await setOutreachStatus({
                            message_id: d.id,
                            status: "discarded",
                            opportunity_id: opportunityId,
                          });
                        })
                      }
                      data-testid={`discard-${d.id}`}
                    >
                      Discard
                    </button>
                  </>
                )}
              </div>
              {/*
                INTENTIONALLY ABSENT: a "Send" button. v0 cannot transmit
                outreach (spec §11.3). The Plan 3 Task 0a SQLite triggers
                reject status='sent' at the DB layer regardless.
              */}
              {copyMsg && (
                <small data-testid="copy-feedback" style={{ color: "#0a7" }}>
                  {copyMsg}
                </small>
              )}
            </article>
          ))}
        </section>
      )}
    </article>
  );
}
