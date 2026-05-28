import { randomUUID } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import { WorthyfitError } from "@worthyfit/shared";
import type { StepDefinition } from "../step.js";

const InputSchema = z.object({ opportunity_id: z.string().min(1) });
const OutputSchema = z.object({ target_ids: z.array(z.string()) });
type CSInput = z.infer<typeof InputSchema>;
type CSOutput = z.infer<typeof OutputSchema>;

export const CONNECTION_SUGGEST_PROMPT_VERSION = "connection_suggest_v1" as const;

// v0 is rule-only: spec §7 says "uses founder/CEO/recruiter from seed; no
// external search in v0". Cheap-tier AI rewording would add no signal and
// would burn budget, so we omit it. Confidence is conservative (0.5).
export function connectionSuggestStep(): StepDefinition<CSInput, CSOutput> {
  return {
    kind: "connection.suggest",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ opportunity_id }) =>
      `connection.suggest:${opportunity_id}:${CONNECTION_SUGGEST_PROMPT_VERSION}`,
    handler: async ({ input }) => {
      const db = openDb();
      const opp = db.$client.prepare(`
        SELECT r.company_id, r.jd_text
        FROM opportunities o JOIN roles r ON r.id = o.role_id
        WHERE o.id = ?
      `).get(input.opportunity_id) as { company_id: string; jd_text: string } | undefined;
      if (!opp) throw new WorthyfitError("not_found", `opportunity not found: ${input.opportunity_id}`);

      const founders = db.$client
        .prepare("SELECT id, name, linkedin FROM founders WHERE company_id = ? LIMIT 5")
        .all(opp.company_id) as Array<{ id: string; name: string; linkedin: string | null }>;

      type TargetRow = {
        id: string; name: string; role_title: string | null;
        channel: "email" | "linkedin" | "unknown"; source_url: string | null;
        relevance_reason: string;
      };
      const targets: TargetRow[] = [];

      for (const f of founders) {
        targets.push({
          id: randomUUID(), name: f.name, role_title: "Founder",
          channel: f.linkedin ? "linkedin" : "unknown",
          source_url: f.linkedin,
          relevance_reason: "Founder at the company; tends to read inbound notes directly at small/early-stage scale.",
        });
      }

      // Recruiter inference: grep the JD for an email address.
      const emailMatch = opp.jd_text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
      if (emailMatch && targets.length < 5) {
        targets.push({
          id: randomUUID(), name: "Recruiter (from JD)", role_title: "Recruiter",
          channel: "email", source_url: `mailto:${emailMatch[0]}`,
          relevance_reason: "Email surfaced in the JD itself — likely the listed contact for this role.",
        });
      }

      if (targets.length === 0) {
        throw new WorthyfitError("missing_evidence",
          `no connection targets resolvable from seeded data for ${input.opportunity_id}`);
      }

      const now = new Date().toISOString();
      const insert = db.$client.prepare(`
        INSERT INTO connection_targets (id, opportunity_id, company_id, name, role_title, channel,
                                        source_url, relevance_reason, confidence, prompt_version, model, cost_usd, created_at)
        VALUES (@id, @opp, @cid, @name, @rt, @ch, @url, @rr, 0.5, @pv, 'rule-v1', 0, @now)
      `);
      const tx = db.$client.transaction(() => {
        for (const t of targets) insert.run({
          id: t.id, opp: input.opportunity_id, cid: opp.company_id,
          name: t.name, rt: t.role_title, ch: t.channel, url: t.source_url,
          rr: t.relevance_reason, pv: CONNECTION_SUGGEST_PROMPT_VERSION, now,
        });
      });
      tx();

      return { output: { target_ids: targets.map((t) => t.id) }, cost_usd: 0 };
    },
  };
}
