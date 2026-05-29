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
