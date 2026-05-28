"use client";

import { useTransition } from "react";
import { suggestConnections } from "./actions.js";

export function FindConnections({ opportunityId }: { opportunityId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <section data-testid="find-connections">
      <p>No connection targets yet for this opportunity.</p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await suggestConnections({ opportunity_id: opportunityId });
          })
        }
        data-testid="find-connections-button"
      >
        {pending ? "Finding…" : "Find Connections"}
      </button>
    </section>
  );
}
