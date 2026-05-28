"use client";

import { useTransition } from "react";
import { refreshFeed } from "./actions.js";

export const WARMING_COPY = "Warming up your feed — happens once.";

export function Warming({ userId, profileId }: { userId: string; profileId: string | null }) {
  const [pending, startTransition] = useTransition();
  return (
    <section data-testid="feed-warming">
      <h2>{WARMING_COPY}</h2>
      <p style={{ color: "#666" }}>
        We&apos;re scoring the seeded companies + roles against your profile. This takes a
        couple of minutes the first time.
      </p>
      <button
        type="button"
        disabled={pending || !profileId}
        onClick={() =>
          startTransition(async () => {
            await refreshFeed({ user_id: userId, profile_id: profileId });
          })
        }
        data-testid="warming-refresh"
      >
        {pending ? "Refreshing…" : "Check progress"}
      </button>
    </section>
  );
}
