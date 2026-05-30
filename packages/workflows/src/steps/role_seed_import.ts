import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";

const InputSchema = z.object({});
const OutputSchema = z.object({
  companies: z.number().int().nonnegative(),
  founders: z.number().int().nonnegative(),
  roles: z.number().int().nonnegative(),
  seed_hash: z.string(),
});

type RoleSeedImportInput = z.infer<typeof InputSchema>;
type RoleSeedImportOutput = z.infer<typeof OutputSchema>;

const CompanyRecord = z.object({
  id: z.string(),
  name: z.string(),
  website: z.string().nullable().optional(),
  stage: z.string().nullable().optional(),
  sector: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
});
const FounderRecord = z.object({
  id: z.string(),
  company_id: z.string(),
  name: z.string(),
  linkedin: z.string().nullable().optional(),
  signal_notes: z.string().nullable().optional(),
});
const RoleRecord = z.object({
  id: z.string(),
  company_id: z.string(),
  title: z.string(),
  jd_text: z.string(),
  seniority: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  remote_policy: z.string().nullable().optional(),
  posted_at: z.string().nullable().optional(),
});

export function roleSeedImportStep(deps: { seedDir: string }): StepDefinition<RoleSeedImportInput, RoleSeedImportOutput> {
  return {
    kind: "role.seed.import",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    idempotencyKey: () => {
      const buf = [
        readFileSync(join(deps.seedDir, "companies.json"), "utf-8"),
        readFileSync(join(deps.seedDir, "founders.json"), "utf-8"),
        readFileSync(join(deps.seedDir, "roles.json"), "utf-8"),
      ].join("\n---\n");
      return `role.seed.import:${createHash("sha256").update(buf).digest("hex")}`;
    },
    handler: async () => {
      const companies = z.array(CompanyRecord).parse(
        JSON.parse(readFileSync(join(deps.seedDir, "companies.json"), "utf-8")),
      );
      const founders = z.array(FounderRecord).parse(
        JSON.parse(readFileSync(join(deps.seedDir, "founders.json"), "utf-8")),
      );
      const roles = z.array(RoleRecord).parse(
        JSON.parse(readFileSync(join(deps.seedDir, "roles.json"), "utf-8")),
      );

      const db = openDb();
      const upsertCompany = db.$client.prepare(`
        INSERT INTO companies (id, name, website, stage, sector, summary)
        VALUES (@id, @name, @website, @stage, @sector, @summary)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, website=excluded.website, stage=excluded.stage,
          sector=excluded.sector, summary=excluded.summary
      `);
      const upsertFounder = db.$client.prepare(`
        INSERT INTO founders (id, company_id, name, linkedin, signal_notes)
        VALUES (@id, @company_id, @name, @linkedin, @signal_notes)
        ON CONFLICT(id) DO UPDATE SET
          company_id=excluded.company_id, name=excluded.name,
          linkedin=excluded.linkedin, signal_notes=excluded.signal_notes
      `);
      const upsertRole = db.$client.prepare(`
        INSERT INTO roles (id, company_id, title, jd_text, seniority, location, remote_policy, posted_at, source)
        VALUES (@id, @company_id, @title, @jd_text, @seniority, @location, @remote_policy, @posted_at, 'seed')
        ON CONFLICT(id) DO UPDATE SET
          company_id=excluded.company_id, title=excluded.title, jd_text=excluded.jd_text,
          seniority=excluded.seniority, location=excluded.location,
          remote_policy=excluded.remote_policy, posted_at=excluded.posted_at
      `);

      const tx = db.$client.transaction(() => {
        for (const c of companies) upsertCompany.run({
          id: c.id, name: c.name, website: c.website ?? null, stage: c.stage ?? null,
          sector: c.sector ?? null, summary: c.summary ?? null,
        });
        for (const f of founders) upsertFounder.run({
          id: f.id, company_id: f.company_id, name: f.name,
          linkedin: f.linkedin ?? null, signal_notes: f.signal_notes ?? null,
        });
        for (const r of roles) upsertRole.run({
          id: r.id, company_id: r.company_id, title: r.title, jd_text: r.jd_text,
          seniority: r.seniority ?? null, location: r.location ?? null,
          remote_policy: r.remote_policy ?? null, posted_at: r.posted_at ?? null,
        });
      });
      tx();

      const buf = [
        readFileSync(join(deps.seedDir, "companies.json"), "utf-8"),
        readFileSync(join(deps.seedDir, "founders.json"), "utf-8"),
        readFileSync(join(deps.seedDir, "roles.json"), "utf-8"),
      ].join("\n---\n");
      return {
        output: {
          companies: companies.length,
          founders: founders.length,
          roles: roles.length,
          seed_hash: createHash("sha256").update(buf).digest("hex"),
        },
        cost_usd: 0,
      };
    },
  };
}
