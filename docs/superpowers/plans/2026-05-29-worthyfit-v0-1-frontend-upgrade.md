# WorthyFit v0.1 Frontend Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade WorthyFit from harness UI to a polished Application Command Center with trustworthy score provenance, a cockpit-style feed, research memo opportunity pages, honest Connect states, and a denser pipeline board.

**Architecture:** Add a small app-local design system under `apps/web/src/app/ui`, move global visual tokens to `apps/web/src/app/globals.css`, and refactor the existing App Router pages route-by-route. Keep data access server-side. Use client components only for interactions already requiring them: feed selection, pipeline drag/drop, confirm buttons, copy buttons, and server action triggers.

**Tech Stack:** Next.js App Router, React Server Components, TypeScript, CSS modules/global CSS variables, existing SQLite/Drizzle data layer, Vitest, Playwright.

---

## File Structure

Create:

- `apps/web/src/app/globals.css` - app-wide design tokens, shell layout, primitives, responsive rules.
- `apps/web/src/app/ui/app-shell.tsx` - shell wrapper with sidebar, top command bar, and page slot.
- `apps/web/src/app/ui/badges.tsx` - effort, provenance, risk, confidence, and mode badges.
- `apps/web/src/app/ui/score.tsx` - score tile and compact confidence meter.
- `apps/web/src/app/ui/empty-state.tsx` - consistent empty state.
- `apps/web/src/app/ui/evidence.tsx` - evidence/missing-info chips.
- `apps/web/src/app/feed/feed-cockpit.tsx` - client-side selected-card cockpit with evidence drawer.

Modify:

- `apps/web/src/app/layout.tsx` - import global CSS and wrap non-admin routes in basic document styling.
- `apps/web/src/app/feed/page.tsx` - enrich feed card query with provenance/evidence fields and render cockpit.
- `apps/web/src/app/feed/feed-board.tsx` - replace or retire with `FeedCockpit`.
- `apps/web/src/app/opportunities/[id]/page.tsx` - convert to research memo layout.
- `apps/web/src/app/opportunities/[id]/score-panel.tsx` - convert to score breakdown using UI primitives.
- `apps/web/src/app/opportunities/[id]/connect/page.tsx` - convert to relationship workspace.
- `apps/web/src/app/opportunities/[id]/connect/connect-card.tsx` - polish target/draft presentation.
- `apps/web/src/app/opportunities/[id]/connect/find-connections.tsx` - show honest missing-external-data state.
- `apps/web/src/app/pipeline/page.tsx` - add score/effort data to pipeline cards.
- `apps/web/src/app/pipeline/board.tsx` - polish board layout and card styling.
- Existing tests under `apps/web/src/app/**` - update expected text/testids without weakening behavioral coverage.
- `apps/web/e2e/smoke.spec.ts` - verify new feed cockpit and visible provenance.

Do not modify:

- scoring formulas
- workflow behavior
- database schema
- real send/apply behavior

---

## Task 1: Global Design Tokens And App Shell

**Files:**
- Create: `apps/web/src/app/globals.css`
- Create: `apps/web/src/app/ui/app-shell.tsx`
- Modify: `apps/web/src/app/layout.tsx`
- Test: `apps/web/src/app/ui/app-shell.test.tsx`

- [ ] **Step 1: Write the failing AppShell test**

Create `apps/web/src/app/ui/app-shell.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppShell } from "./app-shell";

describe("AppShell", () => {
  it("renders WorthyFit navigation and fixture mode provenance", () => {
    render(
      <AppShell mode="Fixture Demo" summary="5 scored opportunities">
        <main>Page body</main>
      </AppShell>,
    );

    expect(screen.getByText("WorthyFit")).toBeInTheDocument();
    expect(screen.getByText("Feed")).toBeInTheDocument();
    expect(screen.getByText("Pipeline")).toBeInTheDocument();
    expect(screen.getByText("Fixture Demo")).toBeInTheDocument();
    expect(screen.getByText("5 scored opportunities")).toBeInTheDocument();
    expect(screen.getByText("Page body")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the failing test**

Run:

```powershell
corepack pnpm --filter @worthyfit/web test -- --run src/app/ui/app-shell.test.tsx
```

Expected: fail because `app-shell.tsx` does not exist.

- [ ] **Step 3: Add global CSS tokens**

Create `apps/web/src/app/globals.css`:

```css
:root {
  --wf-canvas: #f6f1e8;
  --wf-canvas-2: #eee6d8;
  --wf-surface: #fffdf8;
  --wf-surface-strong: #ffffff;
  --wf-ink: #20241f;
  --wf-muted: #65706a;
  --wf-border: #ded6c8;
  --wf-border-strong: #c7bba8;
  --wf-worthy: #0b7a5a;
  --wf-worthy-soft: #dff2e9;
  --wf-watch: #315f8f;
  --wf-watch-soft: #dfeaf7;
  --wf-risk: #a96510;
  --wf-risk-soft: #faecd5;
  --wf-skip: #944737;
  --wf-skip-soft: #f4dfdb;
  --wf-evidence: #dceee9;
  --wf-shadow: 0 20px 70px rgba(55, 45, 30, 0.12);
  --wf-radius: 8px;
  --wf-radius-sm: 6px;
  --wf-sidebar: 236px;
  --wf-topbar: 68px;
  --wf-font: Aptos, "Segoe UI", system-ui, sans-serif;
  --wf-mono: "Cascadia Code", "SFMono-Regular", Consolas, monospace;
}

* {
  box-sizing: border-box;
}

html,
body {
  min-height: 100%;
}

body {
  margin: 0;
  background:
    linear-gradient(135deg, rgba(11, 122, 90, 0.05), transparent 34%),
    linear-gradient(45deg, rgba(169, 101, 16, 0.05), transparent 30%),
    var(--wf-canvas);
  color: var(--wf-ink);
  font-family: var(--wf-font);
}

a {
  color: inherit;
}

button,
input,
textarea {
  font: inherit;
}

button:focus-visible,
a:focus-visible,
input:focus-visible,
textarea:focus-visible {
  outline: 3px solid rgba(11, 122, 90, 0.32);
  outline-offset: 2px;
}

.wf-shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: var(--wf-sidebar) minmax(0, 1fr);
}

.wf-sidebar {
  border-right: 1px solid var(--wf-border);
  background: rgba(255, 253, 248, 0.78);
  backdrop-filter: blur(18px);
  padding: 24px 18px;
  position: sticky;
  top: 0;
  height: 100vh;
}

.wf-brand {
  display: grid;
  gap: 4px;
  margin-bottom: 28px;
}

.wf-brand strong {
  font-size: 22px;
}

.wf-brand span {
  color: var(--wf-muted);
  font-size: 12px;
}

.wf-nav {
  display: grid;
  gap: 8px;
}

.wf-nav a {
  text-decoration: none;
  border-radius: var(--wf-radius-sm);
  padding: 10px 12px;
  color: var(--wf-muted);
}

.wf-nav a:hover {
  background: var(--wf-surface);
  color: var(--wf-ink);
}

.wf-main-frame {
  min-width: 0;
}

.wf-topbar {
  min-height: var(--wf-topbar);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding: 18px 28px;
  border-bottom: 1px solid var(--wf-border);
  background: rgba(246, 241, 232, 0.82);
  backdrop-filter: blur(18px);
  position: sticky;
  top: 0;
  z-index: 20;
}

.wf-page {
  padding: 28px;
}

.wf-page-header {
  display: grid;
  gap: 8px;
  margin-bottom: 22px;
}

.wf-page-header h1 {
  margin: 0;
  font-size: 32px;
  line-height: 1.1;
}

.wf-page-header p {
  margin: 0;
  color: var(--wf-muted);
}

.wf-card {
  background: var(--wf-surface);
  border: 1px solid var(--wf-border);
  border-radius: var(--wf-radius);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.8);
}

.wf-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  border: 1px solid var(--wf-border-strong);
  border-radius: var(--wf-radius-sm);
  background: var(--wf-surface-strong);
  color: var(--wf-ink);
  padding: 7px 10px;
  text-decoration: none;
  cursor: pointer;
}

.wf-button[disabled] {
  cursor: not-allowed;
  opacity: 0.48;
}

.wf-button-primary {
  background: var(--wf-worthy);
  border-color: var(--wf-worthy);
  color: white;
}

@media (max-width: 860px) {
  .wf-shell {
    grid-template-columns: 1fr;
  }

  .wf-sidebar {
    position: static;
    height: auto;
    border-right: 0;
    border-bottom: 1px solid var(--wf-border);
  }

  .wf-nav {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .wf-page {
    padding: 18px;
  }
}
```

- [ ] **Step 4: Add AppShell**

Create `apps/web/src/app/ui/app-shell.tsx`:

```tsx
import Link from "next/link";
import type { ReactNode } from "react";

export function AppShell({
  children,
  mode = "Fixture Demo",
  summary = "Evidence-first application cockpit",
}: {
  children: ReactNode;
  mode?: string;
  summary?: string;
}) {
  return (
    <div className="wf-shell">
      <aside className="wf-sidebar" aria-label="Primary">
        <div className="wf-brand">
          <strong>WorthyFit</strong>
          <span>Application Command Center</span>
        </div>
        <nav className="wf-nav">
          <Link href="/feed">Feed</Link>
          <Link href="/pipeline">Pipeline</Link>
          <Link href="/onboard">Profile</Link>
          <Link href="/admin/jobs">Admin</Link>
        </nav>
      </aside>
      <div className="wf-main-frame">
        <header className="wf-topbar">
          <span>{summary}</span>
          <strong>{mode}</strong>
        </header>
        {children}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Import CSS in root layout**

Modify `apps/web/src/app/layout.tsx`:

```tsx
import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "WorthyFit" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 6: Run tests**

Run:

```powershell
corepack pnpm --filter @worthyfit/web test -- --run src/app/ui/app-shell.test.tsx
corepack pnpm --filter @worthyfit/web typecheck
```

Expected: tests pass and typecheck exits 0.

- [ ] **Step 7: Commit**

```powershell
git add apps/web/src/app/globals.css apps/web/src/app/layout.tsx apps/web/src/app/ui/app-shell.tsx apps/web/src/app/ui/app-shell.test.tsx
git commit -m "P4.T1: add WorthyFit app shell and design tokens"
```

---

## Task 2: UI Primitives For Provenance, Effort, Scores, And Evidence

**Files:**
- Create: `apps/web/src/app/ui/badges.tsx`
- Create: `apps/web/src/app/ui/score.tsx`
- Create: `apps/web/src/app/ui/evidence.tsx`
- Create: `apps/web/src/app/ui/empty-state.tsx`
- Test: `apps/web/src/app/ui/primitives.test.tsx`

- [ ] **Step 1: Write primitive tests**

Create `apps/web/src/app/ui/primitives.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConfidenceBadge, EffortBadge, ProvenanceBadge } from "./badges";
import { EvidenceChip, MissingInfoChip } from "./evidence";
import { ScoreTile } from "./score";
import { EmptyState } from "./empty-state";

describe("ui primitives", () => {
  it("renders trust/provenance labels", () => {
    render(
      <>
        <EffortBadge effort="watch" />
        <ConfidenceBadge confidence={0.83} />
        <ProvenanceBadge source="Fixture" />
        <EvidenceChip>Founder evidence</EvidenceChip>
        <MissingInfoChip>external company data</MissingInfoChip>
      </>,
    );
    expect(screen.getByText("Watch")).toBeInTheDocument();
    expect(screen.getByText("Confidence high")).toBeInTheDocument();
    expect(screen.getByText("Fixture")).toBeInTheDocument();
    expect(screen.getByText("Founder evidence")).toBeInTheDocument();
    expect(screen.getByText("external company data")).toBeInTheDocument();
  });

  it("renders rounded score without false precision", () => {
    render(<ScoreTile score={46.95} confidence={0.83} label="final score" />);
    expect(screen.getByText("47")).toBeInTheDocument();
    expect(screen.getByText("final score")).toBeInTheDocument();
    expect(screen.getByText("83% confidence")).toBeInTheDocument();
  });

  it("renders a useful empty state", () => {
    render(<EmptyState title="No deep apply yet" body="Evidence is incomplete." />);
    expect(screen.getByText("No deep apply yet")).toBeInTheDocument();
    expect(screen.getByText("Evidence is incomplete.")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the failing test**

```powershell
corepack pnpm --filter @worthyfit/web test -- --run src/app/ui/primitives.test.tsx
```

Expected: fail because primitives do not exist.

- [ ] **Step 3: Implement badges**

Create `apps/web/src/app/ui/badges.tsx`:

```tsx
export type Effort = "deep_apply" | "low_cost_apply" | "watch" | "skip";
export type Provenance = "Rule" | "AI" | "Fixture" | "Seed" | "Missing" | "User";

const effortLabel: Record<Effort, string> = {
  deep_apply: "Deep Apply",
  low_cost_apply: "Low-Cost",
  watch: "Watch",
  skip: "Skip",
};

export function EffortBadge({ effort }: { effort: Effort }) {
  return <span className={`wf-badge wf-badge-${effort}`}>{effortLabel[effort]}</span>;
}

export function ProvenanceBadge({ source }: { source: Provenance }) {
  return <span className={`wf-badge wf-provenance-${source.toLowerCase()}`}>{source}</span>;
}

export function ConfidenceBadge({ confidence }: { confidence: number }) {
  const label = confidence >= 0.7 ? "high" : confidence >= 0.4 ? "medium" : "low";
  return <span className={`wf-badge wf-confidence-${label}`}>Confidence {label}</span>;
}
```

- [ ] **Step 4: Implement score and evidence primitives**

Create `apps/web/src/app/ui/score.tsx`:

```tsx
export function ScoreTile({
  score,
  confidence,
  label,
}: {
  score: number;
  confidence: number;
  label: string;
}) {
  const clamped = Math.max(0, Math.min(1, confidence));
  return (
    <div className="wf-score-tile">
      <strong>{score.toFixed(0)}</strong>
      <span>{label}</span>
      <meter min={0} max={1} value={clamped} aria-label={`${label} confidence`} />
      <small>{Math.round(clamped * 100)}% confidence</small>
    </div>
  );
}
```

Create `apps/web/src/app/ui/evidence.tsx`:

```tsx
import type { ReactNode } from "react";

export function EvidenceChip({ children }: { children: ReactNode }) {
  return <span className="wf-chip wf-chip-evidence">{children}</span>;
}

export function MissingInfoChip({ children }: { children: ReactNode }) {
  return <span className="wf-chip wf-chip-missing">{children}</span>;
}

export function RiskChip({ children }: { children: ReactNode }) {
  return <span className="wf-chip wf-chip-risk">{children}</span>;
}
```

Create `apps/web/src/app/ui/empty-state.tsx`:

```tsx
export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="wf-empty">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}
```

- [ ] **Step 5: Add primitive CSS**

Append to `apps/web/src/app/globals.css`:

```css
.wf-badge,
.wf-chip {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  min-height: 24px;
  border-radius: var(--wf-radius-sm);
  border: 1px solid var(--wf-border);
  padding: 3px 8px;
  font-size: 12px;
  line-height: 1.2;
  white-space: nowrap;
}

.wf-badge-deep_apply,
.wf-confidence-high {
  color: var(--wf-worthy);
  background: var(--wf-worthy-soft);
  border-color: rgba(11, 122, 90, 0.25);
}

.wf-badge-low_cost_apply,
.wf-badge-watch,
.wf-confidence-medium {
  color: var(--wf-watch);
  background: var(--wf-watch-soft);
  border-color: rgba(49, 95, 143, 0.22);
}

.wf-badge-skip,
.wf-confidence-low {
  color: var(--wf-skip);
  background: var(--wf-skip-soft);
  border-color: rgba(148, 71, 55, 0.24);
}

.wf-provenance-fixture,
.wf-provenance-seed {
  color: var(--wf-risk);
  background: var(--wf-risk-soft);
}

.wf-provenance-rule,
.wf-provenance-user,
.wf-chip-evidence {
  color: var(--wf-worthy);
  background: var(--wf-evidence);
}

.wf-provenance-ai,
.wf-provenance-missing,
.wf-chip-missing,
.wf-chip-risk {
  color: var(--wf-risk);
  background: var(--wf-risk-soft);
}

.wf-score-tile {
  display: grid;
  gap: 4px;
  min-width: 108px;
  padding: 10px;
  border-radius: var(--wf-radius);
  background: var(--wf-surface-strong);
  border: 1px solid var(--wf-border);
}

.wf-score-tile strong {
  font-family: var(--wf-mono);
  font-size: 30px;
  line-height: 1;
}

.wf-score-tile span,
.wf-score-tile small {
  color: var(--wf-muted);
  font-size: 12px;
}

.wf-score-tile meter {
  width: 100%;
}

.wf-empty {
  border: 1px dashed var(--wf-border-strong);
  border-radius: var(--wf-radius);
  padding: 16px;
  color: var(--wf-muted);
  background: rgba(255, 253, 248, 0.58);
}

.wf-empty p {
  margin: 6px 0 0;
}
```

- [ ] **Step 6: Run tests**

```powershell
corepack pnpm --filter @worthyfit/web test -- --run src/app/ui/primitives.test.tsx
corepack pnpm --filter @worthyfit/web typecheck
```

Expected: pass.

- [ ] **Step 7: Commit**

```powershell
git add apps/web/src/app/globals.css apps/web/src/app/ui
git commit -m "P4.T2: add score and provenance UI primitives"
```

---

## Task 3: Feed Cockpit

**Files:**
- Create: `apps/web/src/app/feed/feed-cockpit.tsx`
- Modify: `apps/web/src/app/feed/page.tsx`
- Modify: `apps/web/src/app/feed/feed-board.tsx` or remove it if unused
- Test: `apps/web/src/app/feed/page.test.tsx`

- [ ] **Step 1: Extend `FeedCard` shape**

In the new cockpit component, use this type:

```tsx
export type FeedCard = {
  opportunity_id: string;
  company_name: string;
  role_title: string;
  final_score: number;
  effort_recommendation: "deep_apply" | "low_cost_apply" | "watch" | "skip";
  overall_confidence: number;
  one_line_reason: string;
  company_future_sum: number | null;
  founder_quality_sum: number | null;
  missing_info: string[];
  risk_flags: string[];
  provenance: Array<"Rule" | "AI" | "Fixture" | "Seed" | "Missing" | "User">;
};
```

- [ ] **Step 2: Write/adjust feed page tests**

Update `apps/web/src/app/feed/page.test.tsx` to assert:

```tsx
expect(screen.getByText("Application Command Center")).toBeInTheDocument();
expect(screen.getByText("Fixture Demo")).toBeInTheDocument();
expect(screen.getByText("Daily Worthy Feed")).toBeInTheDocument();
expect(screen.getAllByText("Fixture").length).toBeGreaterThan(0);
```

Keep existing tests that verify warming/refresh behavior.

- [ ] **Step 3: Implement `FeedCockpit`**

Create `apps/web/src/app/feed/feed-cockpit.tsx`:

```tsx
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ConfidenceBadge, EffortBadge, ProvenanceBadge, type Effort, type Provenance } from "../ui/badges";
import { EmptyState } from "../ui/empty-state";
import { EvidenceChip, MissingInfoChip, RiskChip } from "../ui/evidence";
import { ScoreTile } from "../ui/score";

export type FeedCard = {
  opportunity_id: string;
  company_name: string;
  role_title: string;
  final_score: number;
  effort_recommendation: Effort;
  overall_confidence: number;
  one_line_reason: string;
  company_future_sum: number | null;
  founder_quality_sum: number | null;
  missing_info: string[];
  risk_flags: string[];
  provenance: Provenance[];
};

const GROUPS: Array<{ key: Effort; label: string; empty: string }> = [
  { key: "deep_apply", label: "Deep Apply", empty: "No high-conviction target yet. Evidence or fit is still incomplete." },
  { key: "low_cost_apply", label: "Low-Cost Apply", empty: "No quick-win applications yet." },
  { key: "watch", label: "Watch", empty: "No watchlist roles yet." },
  { key: "skip", label: "Skip", empty: "No explicit skips yet." },
];

export function FeedCockpit({ cards }: { cards: FeedCard[] }) {
  const [selectedId, setSelectedId] = useState(cards[0]?.opportunity_id ?? null);
  const selected = cards.find((c) => c.opportunity_id === selectedId) ?? cards[0] ?? null;
  const grouped = useMemo(() => {
    const map = new Map<Effort, FeedCard[]>();
    for (const g of GROUPS) map.set(g.key, []);
    for (const card of cards) map.get(card.effort_recommendation)?.push(card);
    return map;
  }, [cards]);

  return (
    <section className="wf-feed-cockpit" data-testid="feed-board">
      <div className="wf-feed-lanes">
        {GROUPS.map((group) => {
          const groupCards = grouped.get(group.key) ?? [];
          const avg =
            groupCards.length === 0
              ? 0
              : groupCards.reduce((sum, card) => sum + card.final_score, 0) / groupCards.length;
          return (
            <section className="wf-lane wf-card" data-testid={`feed-group-${group.key}`} key={group.key}>
              <header className="wf-lane-header">
                <div>
                  <h2>{group.label}</h2>
                  <span>{groupCards.length} roles</span>
                </div>
                <strong>{avg.toFixed(0)}</strong>
              </header>
              {groupCards.length === 0 ? (
                <EmptyState title="Nothing here yet" body={group.empty} />
              ) : (
                <ul className="wf-opportunity-list">
                  {groupCards.map((card) => (
                    <li key={card.opportunity_id}>
                      <button
                        type="button"
                        className={`wf-opportunity-card ${selected?.opportunity_id === card.opportunity_id ? "is-selected" : ""}`}
                        onClick={() => setSelectedId(card.opportunity_id)}
                        data-testid={`feed-card-${card.opportunity_id}`}
                      >
                        <span className="wf-card-title">{card.company_name}</span>
                        <span className="wf-card-role">{card.role_title}</span>
                        <span className="wf-card-meta">
                          <EffortBadge effort={card.effort_recommendation} />
                          <ConfidenceBadge confidence={card.overall_confidence} />
                        </span>
                        <span className="wf-card-reason">{card.one_line_reason}</span>
                        <span className="wf-card-provenance">
                          {card.provenance.slice(0, 3).map((p) => (
                            <ProvenanceBadge key={p} source={p} />
                          ))}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <aside className="wf-evidence-drawer wf-card" aria-label="Selected opportunity evidence">
        {selected ? (
          <>
            <div className="wf-drawer-header">
              <div>
                <p>Selected memo</p>
                <h2>{selected.company_name}</h2>
                <span>{selected.role_title}</span>
              </div>
              <ScoreTile score={selected.final_score} confidence={selected.overall_confidence} label="final score" />
            </div>
            <div className="wf-drawer-section">
              <h3>Trust Labels</h3>
              <div className="wf-chip-row">
                {selected.provenance.map((p) => (
                  <ProvenanceBadge key={p} source={p} />
                ))}
              </div>
            </div>
            <div className="wf-drawer-section">
              <h3>Score Signals</h3>
              <div className="wf-signal-grid">
                <span>Xinrong sum</span>
                <strong>{selected.company_future_sum ?? "Missing"}</strong>
                <span>Huawei sum</span>
                <strong>{selected.founder_quality_sum ?? "Missing"}</strong>
              </div>
            </div>
            <div className="wf-drawer-section">
              <h3>Evidence</h3>
              <EvidenceChip>{selected.one_line_reason}</EvidenceChip>
            </div>
            <div className="wf-drawer-section">
              <h3>Missing Info</h3>
              <div className="wf-chip-row">
                {selected.missing_info.length === 0 ? (
                  <EvidenceChip>No required missing info recorded</EvidenceChip>
                ) : (
                  selected.missing_info.map((m) => <MissingInfoChip key={m}>{m}</MissingInfoChip>)
                )}
              </div>
            </div>
            <div className="wf-drawer-section">
              <h3>Risks</h3>
              <div className="wf-chip-row">
                {selected.risk_flags.length === 0 ? (
                  <EvidenceChip>No explicit risk flag</EvidenceChip>
                ) : (
                  selected.risk_flags.map((r) => <RiskChip key={r}>{r}</RiskChip>)
                )}
              </div>
            </div>
            <div className="wf-drawer-actions">
              <Link className="wf-button wf-button-primary" href={`/opportunities/${selected.opportunity_id}`}>
                Open Memo
              </Link>
              <Link className="wf-button" href={`/opportunities/${selected.opportunity_id}/connect`}>
                Connect
              </Link>
            </div>
          </>
        ) : (
          <EmptyState title="No scored roles" body="Confirm resume assets and run feed generation." />
        )}
      </aside>
    </section>
  );
}
```

- [ ] **Step 4: Add feed cockpit CSS**

Append to `apps/web/src/app/globals.css`:

```css
.wf-feed-cockpit {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 18px;
  align-items: start;
}

.wf-feed-lanes {
  display: grid;
  grid-template-columns: repeat(2, minmax(260px, 1fr));
  gap: 14px;
}

.wf-lane {
  padding: 14px;
}

.wf-lane-header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: start;
  margin-bottom: 12px;
}

.wf-lane-header h2 {
  margin: 0;
  font-size: 18px;
}

.wf-lane-header span {
  color: var(--wf-muted);
  font-size: 12px;
}

.wf-lane-header strong {
  font-family: var(--wf-mono);
  font-size: 22px;
}

.wf-opportunity-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 10px;
}

.wf-opportunity-card {
  width: 100%;
  text-align: left;
  display: grid;
  gap: 7px;
  border: 1px solid var(--wf-border);
  border-radius: var(--wf-radius);
  background: var(--wf-surface-strong);
  color: var(--wf-ink);
  padding: 12px;
  cursor: pointer;
}

.wf-opportunity-card:hover,
.wf-opportunity-card.is-selected {
  border-color: var(--wf-worthy);
  box-shadow: 0 0 0 3px rgba(11, 122, 90, 0.08);
}

.wf-card-title {
  font-weight: 700;
}

.wf-card-role,
.wf-card-reason {
  color: var(--wf-muted);
  font-size: 13px;
}

.wf-card-meta,
.wf-card-provenance,
.wf-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.wf-evidence-drawer {
  position: sticky;
  top: calc(var(--wf-topbar) + 20px);
  padding: 16px;
  display: grid;
  gap: 16px;
}

.wf-drawer-header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.wf-drawer-header p,
.wf-drawer-header h2,
.wf-drawer-header span {
  margin: 0;
}

.wf-drawer-header p,
.wf-drawer-header span {
  color: var(--wf-muted);
}

.wf-drawer-section {
  display: grid;
  gap: 8px;
}

.wf-drawer-section h3 {
  margin: 0;
  font-size: 13px;
  text-transform: uppercase;
  color: var(--wf-muted);
}

.wf-signal-grid {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
  font-size: 14px;
}

.wf-drawer-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

@media (max-width: 1180px) {
  .wf-feed-cockpit {
    grid-template-columns: 1fr;
  }

  .wf-evidence-drawer {
    position: static;
  }
}

@media (max-width: 760px) {
  .wf-feed-lanes {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 5: Update feed page query and shell**

Modify `apps/web/src/app/feed/page.tsx` to:

- import `AppShell`
- import `FeedCockpit`
- parse `company_future_raw_json`, `founder_quality_raw_json`, `missing_info_json`, and `risk_flags_json`
- compute Xinrong/Huawei sums
- pass provenance `["Fixture", "Seed", "Rule", "AI", "Missing"]` while fixture mode is active
- wrap page content in `<AppShell mode="Fixture Demo" summary={`${cards.length} scored opportunities`}>`

Use this helper inside `page.tsx`:

```tsx
function parseJsonArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}
```

- [ ] **Step 6: Run tests and open page**

```powershell
corepack pnpm --filter @worthyfit/web test -- --run src/app/feed/page.test.tsx
corepack pnpm --filter @worthyfit/web typecheck
```

Then verify in browser at `http://localhost:3000/feed`.

- [ ] **Step 7: Commit**

```powershell
git add apps/web/src/app/feed apps/web/src/app/globals.css
git commit -m "P4.T3: upgrade feed into application cockpit"
```

---

## Task 4: Opportunity Research Memo And Score Breakdown

**Files:**
- Modify: `apps/web/src/app/opportunities/[id]/page.tsx`
- Modify: `apps/web/src/app/opportunities/[id]/score-panel.tsx`
- Test: `apps/web/src/app/opportunities/[id]/page.test.tsx`

- [ ] **Step 1: Update opportunity page tests**

Update assertions to require:

```tsx
expect(screen.getByText("Research Memo")).toBeInTheDocument();
expect(screen.getByText("Why Worthy")).toBeInTheDocument();
expect(screen.getByText("Why Not Yet")).toBeInTheDocument();
expect(screen.getByText("Fixture")).toBeInTheDocument();
```

- [ ] **Step 2: Refactor page layout**

Modify `apps/web/src/app/opportunities/[id]/page.tsx` so the main render shape is:

```tsx
<AppShell mode="Fixture Demo" summary="Opportunity research memo">
  <main className="wf-page">
    <nav className="wf-back-nav">
      <Link href="/feed">Back to feed</Link>
    </nav>
    <header className="wf-memo-header">
      <div>
        <p>Research Memo</p>
        <h1>{opp.company_name}</h1>
        <span>{opp.role_title}</span>
      </div>
      {score ? (
        <ScoreTile score={score.final_score} confidence={score.overall_confidence} label="final score" />
      ) : null}
    </header>
    <section className="wf-memo-grid">
      <div className="wf-memo-main">
        <section className="wf-card wf-memo-section">
          <h2>Why Worthy</h2>
          <p>Use the score evidence below to decide whether this role deserves deep work.</p>
        </section>
        <section className="wf-card wf-memo-section">
          <h2>Why Not Yet</h2>
          <p>Fixture and missing external data should lower trust until live research is enabled.</p>
        </section>
        <nav className="wf-memo-actions">
          <Link className="wf-button wf-button-primary" href={`/opportunities/${id}/thesis`}>Thesis</Link>
          <Link className="wf-button" href={`/opportunities/${id}/connect`}>Connection Assist</Link>
          <button className="wf-button" type="button" disabled>Apply Studio v0.2</button>
        </nav>
      </div>
      <aside className="wf-card wf-memo-rail">
        {score ? <ScorePanel row={score} /> : <p>Score not available.</p>}
      </aside>
    </section>
  </main>
</AppShell>
```

- [ ] **Step 3: Refactor `ScorePanel`**

Render six sections:

- Company Future
- Founder Quality
- Role Fit
- User Differentiation
- Application Leverage
- Risk Penalty

Each section uses:

```tsx
<ProvenanceBadge source="Fixture" />
<ProvenanceBadge source="AI" />
<ProvenanceBadge source="Rule" />
```

For full Xinrong/Huawei sum 15, render:

```tsx
<MissingInfoChip>Full score requires exceptional live evidence</MissingInfoChip>
```

- [ ] **Step 4: Add memo CSS**

Append to `globals.css`:

```css
.wf-back-nav {
  margin-bottom: 16px;
  color: var(--wf-muted);
}

.wf-memo-header {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  align-items: start;
  margin-bottom: 18px;
}

.wf-memo-header p,
.wf-memo-header h1,
.wf-memo-header span {
  margin: 0;
}

.wf-memo-header p,
.wf-memo-header span {
  color: var(--wf-muted);
}

.wf-memo-header h1 {
  font-size: 36px;
  line-height: 1.05;
}

.wf-memo-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 400px;
  gap: 18px;
  align-items: start;
}

.wf-memo-main,
.wf-memo-rail,
.wf-score-breakdown {
  display: grid;
  gap: 14px;
}

.wf-memo-section {
  padding: 18px;
}

.wf-memo-section h2 {
  margin: 0 0 8px;
}

.wf-memo-section p {
  margin: 0;
  color: var(--wf-muted);
}

.wf-memo-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.wf-score-section {
  padding: 14px;
  border: 1px solid var(--wf-border);
  border-radius: var(--wf-radius);
  background: var(--wf-surface-strong);
  display: grid;
  gap: 8px;
}

.wf-score-section h3 {
  margin: 0;
  font-size: 15px;
}

@media (max-width: 1080px) {
  .wf-memo-grid {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 5: Run tests**

```powershell
corepack pnpm --filter @worthyfit/web test -- --run src/app/opportunities/[id]/page.test.tsx
corepack pnpm --filter @worthyfit/web typecheck
```

- [ ] **Step 6: Commit**

```powershell
git add apps/web/src/app/opportunities/[id] apps/web/src/app/globals.css
git commit -m "P4.T4: present opportunities as research memos"
```

---

## Task 5: Connect Workspace With Honest Missing-Data State

**Files:**
- Modify: `apps/web/src/app/opportunities/[id]/connect/page.tsx`
- Modify: `apps/web/src/app/opportunities/[id]/connect/connect-card.tsx`
- Modify: `apps/web/src/app/opportunities/[id]/connect/find-connections.tsx`
- Test: `apps/web/src/app/opportunities/[id]/connect/page.test.tsx`

- [ ] **Step 1: Update tests**

Require:

```tsx
expect(screen.getByText("Relationship Workspace")).toBeInTheDocument();
expect(screen.getByText("No verified external contact yet")).toBeInTheDocument();
expect(screen.queryByText("Send")).not.toBeInTheDocument();
```

- [ ] **Step 2: Update Connect page shell**

Render:

```tsx
<AppShell mode="Fixture Demo" summary="Connection assistance uses seed/JD data only">
  <main className="wf-page">
    <nav className="wf-back-nav">
      <Link href={`/opportunities/${id}`}>Back to memo</Link>
    </nav>
    <header className="wf-page-header">
      <p>Relationship Workspace</p>
      <h1>{opp.company_name}</h1>
      <p>{opp.role_title}</p>
    </header>
    <section className="wf-connect-grid">
      <div className="wf-card wf-connect-panel">
        <h2>Connection Targets</h2>
        {targets.length === 0 ? (
          <FindConnections opportunityId={id} />
        ) : (
          targetViews.map((target) => (
            <ConnectCard key={target.id} target={target} opportunityId={id} />
          ))
        )}
      </div>
      <aside className="wf-card wf-connect-panel">
        <h2>Draft Rules</h2>
        <p>Copy only. WorthyFit v0.1 never sends outreach.</p>
        <ProvenanceBadge source="Seed" />
        <ProvenanceBadge source="Missing" />
      </aside>
    </section>
  </main>
</AppShell>
```

- [ ] **Step 3: Make `FindConnections` honest**

It must render:

```tsx
<section className="wf-empty">
  <strong>No verified external contact yet</strong>
  <p>v0.1 can suggest seed founders, JD emails, or user-added contacts. It does not search LinkedIn or send messages.</p>
  <button className="wf-button wf-button-primary" type="button">Find seed contacts</button>
</section>
```

The button keeps the existing server action behavior.

- [ ] **Step 4: Polish `ConnectCard`**

Show:

- target name
- role/contact type
- channel
- relevance reason
- draft bodies if generated
- copy button text
- provenance labels
- no send action

- [ ] **Step 5: Add CSS**

```css
.wf-connect-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 18px;
}

.wf-connect-panel {
  padding: 18px;
  display: grid;
  gap: 14px;
}

.wf-connect-target {
  padding: 14px;
  border: 1px solid var(--wf-border);
  border-radius: var(--wf-radius);
  background: var(--wf-surface-strong);
  display: grid;
  gap: 8px;
}

@media (max-width: 980px) {
  .wf-connect-grid {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 6: Run tests**

```powershell
corepack pnpm --filter @worthyfit/web test -- --run src/app/opportunities/[id]/connect/page.test.tsx
corepack pnpm --filter @worthyfit/web typecheck
```

- [ ] **Step 7: Commit**

```powershell
git add apps/web/src/app/opportunities/[id]/connect apps/web/src/app/globals.css
git commit -m "P4.T5: redesign connect as relationship workspace"
```

---

## Task 6: Pipeline Board Polish

**Files:**
- Modify: `apps/web/src/app/pipeline/page.tsx`
- Modify: `apps/web/src/app/pipeline/board.tsx`
- Test: `apps/web/src/app/pipeline/board.test.tsx`

- [ ] **Step 1: Extend pipeline card query**

In `pipeline/page.tsx`, join the latest score and select:

```sql
s.final_score,
s.effort_recommendation,
s.overall_confidence
```

Add those fields to `PipelineCard`.

- [ ] **Step 2: Wrap page in AppShell**

Use:

```tsx
<AppShell mode="Fixture Demo" summary={`${cards.length} roles in pipeline`}>
  <main className="wf-page">
    <header className="wf-page-header">
      <p>Application Board</p>
      <h1>Pipeline</h1>
      <p>Track role movement without losing score context.</p>
    </header>
    <PipelineBoard cards={cards} />
  </main>
</AppShell>
```

- [ ] **Step 3: Polish board cards**

Each card must show:

- company
- role
- score
- effort badge
- confidence badge
- Open link

- [ ] **Step 4: Add CSS**

```css
.wf-pipeline-board {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(220px, 1fr);
  gap: 12px;
  overflow-x: auto;
  padding-bottom: 10px;
}

.wf-pipeline-column {
  min-height: 360px;
  padding: 12px;
  background: rgba(255, 253, 248, 0.72);
  border: 1px solid var(--wf-border);
  border-radius: var(--wf-radius);
}

.wf-pipeline-card {
  background: var(--wf-surface-strong);
  border: 1px solid var(--wf-border);
  border-radius: var(--wf-radius);
  padding: 12px;
  display: grid;
  gap: 8px;
  cursor: grab;
}
```

- [ ] **Step 5: Run tests**

```powershell
corepack pnpm --filter @worthyfit/web test -- --run src/app/pipeline/board.test.tsx
corepack pnpm --filter @worthyfit/web typecheck
```

- [ ] **Step 6: Commit**

```powershell
git add apps/web/src/app/pipeline apps/web/src/app/globals.css
git commit -m "P4.T6: polish pipeline board with score context"
```

---

## Task 7: End-To-End Visual And Safety Verification

**Files:**
- Modify: `apps/web/e2e/smoke.spec.ts`
- Do not modify runtime code unless a verification failure proves a bug.

- [ ] **Step 1: Update smoke test assertions**

Add checks:

```ts
await expect(page.getByText("Application Command Center")).toBeVisible();
await expect(page.getByText("Fixture Demo")).toBeVisible();
await expect(page.getByTestId("feed-board")).toBeVisible();
await expect(page.getByText("Open Memo").first()).toBeVisible();
```

- [ ] **Step 2: Run focused unit tests**

```powershell
corepack pnpm --filter @worthyfit/web test
```

Expected: all web unit tests pass.

- [ ] **Step 3: Run typecheck**

```powershell
corepack pnpm --filter @worthyfit/web typecheck
```

Expected: exit 0.

- [ ] **Step 4: Run build**

```powershell
corepack pnpm --filter @worthyfit/web build
```

Expected: Next build completes.

- [ ] **Step 5: Run Playwright smoke**

```powershell
corepack pnpm --filter @worthyfit/web test:e2e
```

Expected: smoke passes or reports a specific browser-environment issue. If browser environment fails, run the app manually and capture the failure in the close-out.

- [ ] **Step 6: Manual acceptance checklist**

Open `http://localhost:3000/feed` and verify:

- app no longer looks like black/white harness UI
- left sidebar is visible
- top mode badge says Fixture Demo
- feed has lanes and selected evidence drawer
- each opportunity card shows score, effort, confidence, and provenance
- opportunity detail looks like a research memo
- Connect has an honest no-external-contact state
- Apply Studio remains disabled
- pipeline cards preserve score context

- [ ] **Step 7: Commit verification updates**

```powershell
git add apps/web/e2e/smoke.spec.ts
git commit -m "P4.T7: verify v0.1 frontend cockpit flow"
```

---

## Self-Review Checklist

- Spec coverage:
  - App shell: Task 1
  - Trust/provenance labels: Task 2, Task 3, Task 4, Task 5
  - Feed cockpit: Task 3
  - Opportunity memo: Task 4
  - Connect workspace: Task 5
  - Pipeline polish: Task 6
  - Acceptance verification: Task 7

- Scope:
  - This plan intentionally does not implement live company/founder research.
  - This plan intentionally does not enable Apply Studio, email send, or auto-apply.
  - Admin pages remain mostly utilitarian.

- Commands:
  - Every task has focused tests and typecheck.
  - Final task includes unit, typecheck, build, Playwright, and manual acceptance.
