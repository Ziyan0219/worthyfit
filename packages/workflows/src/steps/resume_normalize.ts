import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { CareerAssetProfile, WorthyfitError } from "@worthyfit/shared";
import { openDb } from "@worthyfit/db";
import type { StepDefinition } from "../step.js";

const InputSchema = z.object({
  profile_id: z.string().min(1),
});

const OutputSchema = z.object({
  profile_id: z.string(),
  assets_written: z.number().int().nonnegative(),
  parsed_json_hash: z.string(),
});

export type ResumeNormalizeInput = z.infer<typeof InputSchema>;
export type ResumeNormalizeOutput = z.infer<typeof OutputSchema>;

function hash(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function resumeNormalizeStep(): StepDefinition<ResumeNormalizeInput, ResumeNormalizeOutput> {
  return {
    kind: "resume.normalize",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    idempotencyKey: ({ profile_id }) => {
      const db = openDb();
      const row = db.$client
        .prepare("SELECT parsed_json FROM career_profiles WHERE id = ?")
        .get(profile_id) as { parsed_json: string } | undefined;
      if (!row) return `resume.normalize:${profile_id}:no-profile`;
      return `resume.normalize:${profile_id}:${hash(row.parsed_json)}`;
    },
    handler: async ({ input }) => {
      const db = openDb();
      const row = db.$client
        .prepare("SELECT parsed_json FROM career_profiles WHERE id = ?")
        .get(input.profile_id) as { parsed_json: string } | undefined;
      if (!row) {
        throw new WorthyfitError("not_found", `career_profiles row not found: ${input.profile_id}`);
      }
      const parsed = CareerAssetProfile.parse(JSON.parse(row.parsed_json));

      const now = new Date().toISOString();
      const insert = db.$client.prepare(`
        INSERT INTO profile_assets (id, profile_id, kind, title, body, normalized_tags, user_confirmed_at, created_at)
        VALUES (@id, @profile_id, @kind, @title, @body, @tags, NULL, @created_at)
      `);

      let written = 0;
      const writeMany = db.$client.transaction(() => {
        for (const p of parsed.projects) {
          insert.run({
            id: randomUUID(),
            profile_id: input.profile_id,
            kind: "project",
            title: p.title,
            body: p.body,
            tags: JSON.stringify(p.tags),
            created_at: now,
          });
          written += 1;
        }
        for (const ex of parsed.experiences) {
          insert.run({
            id: randomUUID(),
            profile_id: input.profile_id,
            kind: "experience",
            title: `${ex.title} @ ${ex.employer}`,
            body: ex.body,
            tags: JSON.stringify([]),
            created_at: now,
          });
          written += 1;
        }
        for (const pp of parsed.proof_points) {
          insert.run({
            id: randomUUID(),
            profile_id: input.profile_id,
            kind: "proof_point",
            title: pp.slice(0, 64),
            body: pp,
            tags: JSON.stringify([]),
            created_at: now,
          });
          written += 1;
        }
        for (const sk of parsed.skills) {
          insert.run({
            id: randomUUID(),
            profile_id: input.profile_id,
            kind: "skill",
            title: sk,
            body: sk,
            tags: JSON.stringify([sk.toLowerCase()]),
            created_at: now,
          });
          written += 1;
        }
      });
      writeMany();

      return {
        output: {
          profile_id: input.profile_id,
          assets_written: written,
          parsed_json_hash: hash(row.parsed_json),
        },
        cost_usd: 0,
      };
    },
  };
}
