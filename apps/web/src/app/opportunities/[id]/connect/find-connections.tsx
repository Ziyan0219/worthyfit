"use client";

import { useTransition } from "react";
import { suggestConnections } from "./actions";

export function FindConnections({ opportunityId }: { opportunityId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <section className="wf-connect-empty" data-testid="find-connections">
      <div>
        <p>Connection Target Search</p>
        <h2>No connection targets yet</h2>
        <span>The v0 workflow can suggest likely founders, hiring managers, and recruiters from seeded data.</span>
      </div>
      <button
        className="wf-button wf-button-primary"
        data-testid="find-connections-button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await suggestConnections({ opportunity_id: opportunityId });
          })
        }
        type="button"
      >
        {pending ? "Finding..." : "Find Connections"}
      </button>
    </section>
  );
}
