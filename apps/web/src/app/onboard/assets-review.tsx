"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { confirmAsset } from "./confirm-action.js";

export type ProfileAssetRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  user_confirmed_at: string | null;
};

const MIN_CONFIRMED = 3;

export function AssetsReview({ assets }: { assets: ProfileAssetRow[] }) {
  const confirmedCount = assets.filter((a) => a.user_confirmed_at !== null).length;
  const canContinue = confirmedCount >= MIN_CONFIRMED;

  return (
    <section data-testid="assets-review">
      <h2>Review extracted assets</h2>
      <p>
        Confirm at least {MIN_CONFIRMED} — these become the evidence the AI cites when
        scoring opportunities. ({confirmedCount} confirmed)
      </p>
      <ul style={{ display: "grid", gap: 12, listStyle: "none", padding: 0 }}>
        {assets.map((a) => (
          <li key={a.id}>
            <AssetCard asset={a} />
          </li>
        ))}
      </ul>
      <div style={{ marginTop: 24 }}>
        {canContinue ? (
          <Link
            href="/feed"
            data-testid="continue-to-feed"
            style={{ padding: "8px 16px", background: "#0a7", color: "white", borderRadius: 4 }}
          >
            Continue to Feed →
          </Link>
        ) : (
          <button
            type="button"
            disabled
            data-testid="continue-to-feed"
            title={`Confirm at least ${MIN_CONFIRMED} assets first`}
            style={{ padding: "8px 16px", opacity: 0.5 }}
          >
            Continue to Feed → (confirm {MIN_CONFIRMED - confirmedCount} more)
          </button>
        )}
      </div>
    </section>
  );
}

function AssetCard({ asset }: { asset: ProfileAssetRow }) {
  const [title, setTitle] = useState(asset.title);
  const [body, setBody] = useState(asset.body);
  const [pending, startTransition] = useTransition();
  const confirmed = asset.user_confirmed_at !== null;

  function onConfirm() {
    startTransition(async () => {
      await confirmAsset({ asset_id: asset.id, title, body });
    });
  }

  return (
    <div
      data-testid={`asset-card-${asset.id}`}
      data-asset-confirmed={confirmed}
      style={{
        border: "1px solid #ddd",
        borderRadius: 6,
        padding: 12,
        background: confirmed ? "#f0fff7" : "#fff",
      }}
    >
      <small style={{ textTransform: "uppercase", color: "#888" }}>{asset.kind}</small>
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        disabled={confirmed}
        style={{ display: "block", width: "100%", marginTop: 4, fontWeight: 600 }}
        data-testid={`asset-title-${asset.id}`}
      />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        disabled={confirmed}
        rows={3}
        style={{ display: "block", width: "100%", marginTop: 4 }}
        data-testid={`asset-body-${asset.id}`}
      />
      {!confirmed && (
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          data-testid={`asset-confirm-${asset.id}`}
          style={{ marginTop: 8 }}
        >
          {pending ? "Saving…" : "Confirm"}
        </button>
      )}
      {confirmed && <em style={{ color: "#0a7" }}>Confirmed</em>}
    </div>
  );
}
