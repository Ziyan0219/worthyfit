import { notFound } from "next/navigation";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: ReactNode }) {
  // Spec §9: admin surface is gated by ADMIN_DEBUG=true. 404 otherwise so the
  // surface is undiscoverable in any environment that hasn't opted in.
  if (process.env.ADMIN_DEBUG !== "true") notFound();
  return (
    <section style={{ fontFamily: "system-ui", padding: 32 }}>
      <nav style={{ display: "flex", gap: 16, marginBottom: 16, color: "#888" }}>
        <strong>admin</strong>
        <a href="/admin/jobs">Jobs</a>
        <a href="/admin/audit">Audit</a>
      </nav>
      {children}
    </section>
  );
}
