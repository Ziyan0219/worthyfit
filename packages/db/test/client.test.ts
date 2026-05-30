import { describe, it, expect, afterEach } from "vitest";
import { unlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, closeDb } from "../src/client.js";

const tmpFile = () => join(tmpdir(), `wf-client-test-${Date.now()}-${Math.random()}.db`);

describe("openDb", () => {
  const created: string[] = [];
  afterEach(() => {
    closeDb();
    for (const f of created) {
      if (existsSync(f)) unlinkSync(f);
    }
    created.length = 0;
  });

  it("opens a fresh SQLite file with WAL journaling", () => {
    const path = tmpFile();
    created.push(path);
    const db = openDb({ path });
    const row = db.$client.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
    expect(row.journal_mode.toLowerCase()).toBe("wal");
  });

  it("returns the same handle on repeated calls (singleton)", () => {
    const path = tmpFile();
    created.push(path);
    const a = openDb({ path });
    const b = openDb({ path });
    expect(a).toBe(b);
  });
});
