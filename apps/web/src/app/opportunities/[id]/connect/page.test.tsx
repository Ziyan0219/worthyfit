import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("__NOT_FOUND__");
  },
}));

import ConnectPage from "./page.js";
import * as actions from "./actions.js";

const USER_ID = "default-user-v0";
let dbPath: string;

function seedOpp(opts: { withTarget?: boolean; withDraft?: boolean } = {}) {
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").run(USER_ID, now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('co1','Anchor')").run();
  db.$client
    .prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','co1','SWE','jd','seed')")
    .run();
  db.$client
    .prepare(`
      INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage,
                                 effort_recommendation, created_at, updated_at)
      VALUES ('opp1', ?, 'r1','feed','not_started','deep_apply', ?, ?)
    `)
    .run(USER_ID, now, now);
  db.$client
    .prepare(`
      INSERT INTO career_profiles (id, user_id, profile_version, raw_resume_text, parsed_json,
                                   parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at)
      VALUES ('pr1', ?, 1, '', '{}', 'v1','fixture-v1', 0, ?, ?)
    `)
    .run(USER_ID, now, now);
  if (opts.withTarget) {
    db.$client
      .prepare(`
        INSERT INTO connection_targets (id, opportunity_id, company_id, name, role_title, channel,
                                        source_url, relevance_reason, confidence, prompt_version,
                                        model, cost_usd, created_at)
        VALUES ('tg1','opp1','co1','Bob CTO','CTO','linkedin','https://l/bob',
                'Founder at the company', 0.5, 'connection_suggest_v1', 'rule-v1', 0, ?)
      `)
      .run(now);
  }
  if (opts.withDraft) {
    db.$client
      .prepare(`
        INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body,
                                       status, prompt_version, model, cost_usd, created_at)
        VALUES ('m1','opp1','tg1','cold_email','S','BODY-CITES-EVIDENCE','draft',
                'outreach_draft_v1','fixture-v1',0, ?)
      `)
      .run(now);
  }
}

beforeEach(() => {
  dbPath = join(tmpdir(), `web-connect-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("ConnectPage", () => {
  it("with no targets: renders the Find Connections affordance", async () => {
    seedOpp();
    const jsx = await ConnectPage({ params: Promise.resolve({ id: "opp1" }) });
    render(jsx);
    expect(screen.getByTestId("find-connections")).toBeInTheDocument();
    expect(screen.getByTestId("find-connections-button")).toBeInTheDocument();
  });

  it("with a target + a draft: renders Copy button and NO Send button anywhere on the page", async () => {
    seedOpp({ withTarget: true, withDraft: true });
    const jsx = await ConnectPage({ params: Promise.resolve({ id: "opp1" }) });
    const { container } = render(jsx);

    // Copy button is present and labeled exactly "Copy"
    expect(screen.getByTestId("copy-m1").textContent).toBe("Copy");
    // No Send button by any case-insensitive role lookup
    expect(screen.queryByRole("button", { name: /send/i })).toBeNull();
    // Source-level: no test id starting with "send" anywhere
    expect(container.querySelector("[data-testid^=send]")).toBeNull();
    // The body containing the user evidence is on screen verbatim.
    expect(screen.getByTestId("draft-body-m1").textContent).toBe("BODY-CITES-EVIDENCE");
  });

  it("connect/actions.ts does NOT export any send-shaped function", () => {
    const exportNames = Object.keys(actions);
    expect(exportNames).not.toContain("sendOutreach");
    expect(exportNames).not.toContain("setOutreachSent");
    expect(exportNames).not.toContain("send");
    // The only mutator with side-effect on outreach_messages.status:
    expect(exportNames).toContain("setOutreachStatus");
  });

  it("setOutreachStatus('approved') is accepted; the DB triggers reject any direct attempt to write 'sent'", async () => {
    seedOpp({ withTarget: true, withDraft: true });
    await actions.setOutreachStatus({
      message_id: "m1",
      status: "approved",
      opportunity_id: "opp1",
    });
    const ok = openDb({ path: dbPath }).$client
      .prepare("SELECT status FROM outreach_messages WHERE id='m1'")
      .get() as { status: string };
    expect(ok.status).toBe("approved");

    // Direct DB poke — same SQL that a buggy action could attempt — must fail.
    expect(() => {
      openDb({ path: dbPath }).$client
        .prepare("UPDATE outreach_messages SET status='sent' WHERE id='m1'")
        .run();
    }).toThrow(/sent|forbidden|abort/i);
  });
});
