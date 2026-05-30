"use client";

import { useState, useTransition } from "react";
import { draftOutreach, setOutreachStatus } from "./actions";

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
    <article className="wf-connect-card" data-testid={`connect-card-${target.id}`}>
      <header className="wf-connect-card-header">
        <div>
          <strong>{target.name}</strong>
          {target.role_title ? <span>{target.role_title}</span> : null}
        </div>
        <small>{target.channel}</small>
      </header>

      <p>{target.relevance_reason}</p>
      {target.source_url && (
        <a className="wf-source-link" href={target.source_url} target="_blank" rel="noreferrer noopener">
          {target.source_url}
        </a>
      )}

      <div className="wf-draft-actions">
        <button
          className="wf-button"
          data-testid={`draft-email-${target.id}`}
          disabled={pending}
          onClick={() => onDraft("cold_email")}
          type="button"
        >
          Draft Email
        </button>
        <button
          className="wf-button"
          data-testid={`draft-linkedin-${target.id}`}
          disabled={pending}
          onClick={() => onDraft("linkedin_note")}
          type="button"
        >
          Draft LinkedIn
        </button>
      </div>

      {target.drafts.length > 0 && (
        <section className="wf-draft-stack">
          {target.drafts.map((d) => (
            <article
              className="wf-draft-card"
              data-draft-status={d.status}
              data-testid={`draft-${d.id}`}
              key={d.id}
            >
              <header>
                <strong>{d.kind.replaceAll("_", " ")}</strong>
                <small>{d.status}</small>
              </header>
              {d.subject && <p className="wf-draft-subject">{d.subject}</p>}
              <pre data-testid={`draft-body-${d.id}`}>{d.body}</pre>
              <div className="wf-draft-actions">
                <button
                  className="wf-button"
                  data-testid={`copy-${d.id}`}
                  onClick={() => copyBody(d.body)}
                  type="button"
                >
                  Copy
                </button>
                {d.status === "draft" && (
                  <>
                    <button
                      className="wf-button"
                      data-testid={`approve-${d.id}`}
                      onClick={() =>
                        startTransition(async () => {
                          await setOutreachStatus({
                            message_id: d.id,
                            status: "approved",
                            opportunity_id: opportunityId,
                          });
                        })
                      }
                      type="button"
                    >
                      Approve
                    </button>
                    <button
                      className="wf-button"
                      data-testid={`discard-${d.id}`}
                      onClick={() =>
                        startTransition(async () => {
                          await setOutreachStatus({
                            message_id: d.id,
                            status: "discarded",
                            opportunity_id: opportunityId,
                          });
                        })
                      }
                      type="button"
                    >
                      Discard
                    </button>
                  </>
                )}
              </div>
              {copyMsg && <small data-testid="copy-feedback">{copyMsg}</small>}
            </article>
          ))}
        </section>
      )}
    </article>
  );
}
