import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { openDb } from "@worthyfit/db";
import { CareerAssetProfile, WorthyfitError, SchemaValidationError } from "@worthyfit/shared";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { buildOutreachDraftPrompt, OUTREACH_DRAFT_PROMPT_VERSION } from "../prompts/outreach_draft.js";

const InputSchema = z.object({
  target_id: z.string().min(1),
  kind: z.enum(["cold_email", "linkedin_note", "follow_up"]),
  opportunity_id: z.string().min(1),
  profile_id: z.string().min(1),
});
const OutputSchema = z.object({ message_id: z.string() });
type OutreachDraftInput = z.infer<typeof InputSchema>;
type OutreachDraftOutput = z.infer<typeof OutputSchema>;

// Router output is either a full draft or an explicit refusal.
const ModelOutput = z.union([
  z.object({ subject: z.string().min(1), body: z.string().min(10) }),
  z.object({ insufficient_evidence: z.literal(true) }),
]);

export function outreachDraftStep(deps: { router: Router }): StepDefinition<OutreachDraftInput, OutreachDraftOutput> {
  return {
    kind: "outreach.draft",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    // Spec §4.2: outreach.draft:{target_id}:{kind}:{prompt_version}
    idempotencyKey: ({ target_id, kind }) => `outreach.draft:${target_id}:${kind}:${OUTREACH_DRAFT_PROMPT_VERSION}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();

      const target = db.$client.prepare(`
        SELECT ct.name, ct.role_title, c.name AS company_name, r.title AS role_title_row
        FROM connection_targets ct
        JOIN opportunities o ON o.id = ct.opportunity_id
        JOIN roles r ON r.id = o.role_id
        JOIN companies c ON c.id = r.company_id
        WHERE ct.id = ?
      `).get(input.target_id) as { name: string; role_title: string | null; company_name: string; role_title_row: string } | undefined;
      if (!target) throw new WorthyfitError("not_found", `connection target not found: ${input.target_id}`);

      const profileRow = db.$client
        .prepare("SELECT parsed_json FROM career_profiles WHERE id = ?")
        .get(input.profile_id) as { parsed_json: string } | undefined;
      if (!profileRow) throw new WorthyfitError("not_found", `profile not found: ${input.profile_id}`);
      const profile = CareerAssetProfile.parse(JSON.parse(profileRow.parsed_json));

      // Fail closed BEFORE the router call: spec §11.1 ("never invent user
      // experience") is cheaper to enforce here than to hope the model refuses.
      if (profile.proof_points.length === 0) {
        throw new WorthyfitError("missing_evidence",
          `outreach.draft refusing to generate: missing required evidence (profile has no proof points to cite)`);
      }

      const prompt = buildOutreachDraftPrompt({
        kind: input.kind,
        target_name: target.name,
        target_role: target.role_title,
        company_name: target.company_name,
        role_title: target.role_title_row,
        profile_summary: profile.summary,
        profile_proof_points: profile.proof_points,
      });
      const inputHash = createHash("sha256").update(prompt).digest("hex");

      // PII guard active. The redacted identity covers the PII-leak Zod check;
      // the model only sees summary + proof_points which by Plan 1's
      // redactProfile contract are non-sensitive.
      const r = await deps.router.invoke({
        purpose: "outreach.draft",
        tier: "cheap",
        prompt_version: OUTREACH_DRAFT_PROMPT_VERSION,
        prompt,
        input_hash: inputHash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity: {
          full_name: profile.identity.full_name,
          email: { value: "", sensitive: true },
          phone: { value: "", sensitive: true },
          address: { value: "", sensitive: true },
          links: [],
        },
        bypass_for_resume_parse: false,
      });

      const parsed = ModelOutput.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(`outreach.draft output shape invalid: ${parsed.error.message}`);
      }
      if ("insufficient_evidence" in parsed.data) {
        throw new WorthyfitError("missing_evidence",
          `outreach.draft model refused: insufficient_evidence`);
      }

      const id = randomUUID();
      const now = new Date().toISOString();
      // status defaults to 'draft'; T0a triggers refuse any other value.
      db.$client.prepare(`
        INSERT INTO outreach_messages (id, opportunity_id, target_id, kind, subject, body,
                                       status, prompt_version, model, cost_usd, created_at)
        VALUES (@id, @opp, @tid, @kind, @subj, @body, 'draft', @pv, @model, @cost, @now)
      `).run({
        id, opp: input.opportunity_id, tid: input.target_id, kind: input.kind,
        subj: parsed.data.subject, body: parsed.data.body,
        pv: OUTREACH_DRAFT_PROMPT_VERSION, model: r.model, cost: r.cost_usd, now,
      });

      return { output: { message_id: id }, cost_usd: r.cost_usd };
    },
  };
}
