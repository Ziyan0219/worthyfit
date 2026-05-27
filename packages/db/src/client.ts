import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type DrizzleClient = ReturnType<typeof drizzle>;

let _instance: DrizzleClient | null = null;

export type OpenOptions = { path?: string };

function resolvePath(opts?: OpenOptions): string {
  const fromOpts = opts?.path;
  const fromEnv = (process.env.DATABASE_URL ?? "").replace(/^file:/, "");
  return fromOpts ?? fromEnv ?? "./storage/worthyfit.db";
}

export function openDb(opts?: OpenOptions): DrizzleClient {
  if (_instance) return _instance;
  const path = resolvePath(opts);
  const dir = dirname(path);
  if (dir && dir !== "." && !existsSync(dir)) mkdirSync(dir, { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("synchronous = NORMAL");
  _instance = drizzle(sqlite);
  return _instance;
}

export function closeDb(): void {
  if (_instance) {
    _instance.$client.close();
    _instance = null;
  }
}
