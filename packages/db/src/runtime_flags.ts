import { openDb } from "./client.js";

export async function setFlag(key: string, value: string): Promise<void> {
  openDb().$client.prepare(`
    INSERT INTO runtime_flags (key, value, updated_at)
    VALUES (@key, @value, @now)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run({ key, value, now: new Date().toISOString() });
}

export async function getFlag(key: string): Promise<string | null> {
  const row = openDb()
    .$client.prepare(`SELECT value FROM runtime_flags WHERE key = ?`)
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}
