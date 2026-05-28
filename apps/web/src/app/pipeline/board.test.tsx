import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { PipelineBoard, STAGES, type PipelineCard } from "./board";

let dbPath: string;

const sample: PipelineCard[] = [
  {
    id: "opp1",
    company_name: "Anchor",
    role_title: "SWE",
    decision_status: "deep_apply",
    stage: "preparing",
  },
];

beforeEach(() => {
  dbPath = join(tmpdir(), `web-pipeline-${Date.now()}-${Math.random()}.db`);
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../../packages/db/drizzle" });
  const db = openDb({ path: dbPath });
  const now = new Date().toISOString();
  db.$client.prepare("INSERT INTO users (id, created_at) VALUES ('u1', ?)").run(now);
  db.$client.prepare("INSERT INTO companies (id, name) VALUES ('c1','Anchor')").run();
  db.$client
    .prepare("INSERT INTO roles (id, company_id, title, jd_text, source) VALUES ('r1','c1','SWE','jd','seed')")
    .run();
  db.$client
    .prepare(`
      INSERT INTO opportunities (id, user_id, role_id, decision_status, pipeline_stage,
                                 effort_recommendation, created_at, updated_at)
      VALUES ('opp1','u1','r1','deep_apply','preparing','deep_apply', ?, ?)
    `)
    .run(now, now);
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
});

describe("PipelineBoard", () => {
  it("renders eight stage columns in the spec §6.3 order", () => {
    render(<PipelineBoard cards={sample} />);
    expect(STAGES.map((s) => s.key)).toEqual([
      "not_started",
      "preparing",
      "applied",
      "follow_up",
      "interview",
      "offer",
      "rejected",
      "closed",
    ]);
    for (const s of STAGES) {
      expect(screen.getByTestId(`pipeline-column-${s.key}`)).toBeInTheDocument();
    }
  });

  it("places each card in its current stage column", () => {
    render(<PipelineBoard cards={sample} />);
    const card = screen.getByTestId("pipeline-card-opp1");
    expect(card.closest('[data-testid="pipeline-column-preparing"]')).toBeTruthy();
  });

  it("dropping a card onto a different column writes pipeline_stage + pipeline_events + audit_logs", async () => {
    render(<PipelineBoard cards={sample} />);
    const card = screen.getByTestId("pipeline-card-opp1");
    const target = screen.getByTestId("pipeline-column-interview");

    // Drag-and-drop in jsdom uses synthetic events; we drive them manually.
    const dataTransfer = {
      data: {} as Record<string, string>,
      setData(type: string, val: string) {
        this.data[type] = val;
      },
      getData(type: string) {
        return this.data[type] ?? "";
      },
      // Some libraries probe these — provide harmless stubs.
      dropEffect: "move",
      effectAllowed: "move",
      types: [] as string[],
    };

    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });

    // Wait a tick for the startTransition + server action.
    await new Promise((r) => setTimeout(r, 30));

    const db = openDb({ path: dbPath });
    const opp = db.$client
      .prepare("SELECT pipeline_stage FROM opportunities WHERE id='opp1'")
      .get() as { pipeline_stage: string };
    expect(opp.pipeline_stage).toBe("interview");
    const ev = db.$client
      .prepare("SELECT kind, payload_json FROM pipeline_events WHERE opportunity_id='opp1'")
      .all() as Array<{ kind: string; payload_json: string }>;
    expect(ev.length).toBe(1);
    const first = ev[0]!;
    expect(first.kind).toBe("stage_changed");
    expect(JSON.parse(first.payload_json)).toEqual({ from: "preparing", to: "interview" });
    const audit = db.$client
      .prepare("SELECT action FROM audit_logs WHERE target_id='opp1'")
      .all() as Array<{ action: string }>;
    expect(audit.some((a) => a.action === "pipeline.event:stage_changed")).toBe(true);
  });
});
