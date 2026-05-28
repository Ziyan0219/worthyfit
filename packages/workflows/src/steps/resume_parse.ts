import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  CareerAssetProfile,
  SchemaValidationError,
  WorthyfitError,
} from "@worthyfit/shared";
import { openDb, enqueueJob } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import { RESUME_PARSE_PROMPT_VERSION, buildResumeParsePrompt } from "../prompts/resume_parse.js";

const InputSchema = z.object({
  profile_id: z.string().min(1),
  user_id: z.string().min(1),
  file_asset_id: z.string().min(1),
});

const OutputSchema = z.object({
  profile_id: z.string(),
  profile_version: z.number().int().positive(),
  parser_prompt_version: z.string(),
  parser_model: z.string(),
});

export type ResumeParseInput = z.infer<typeof InputSchema>;
export type ResumeParseOutput = z.infer<typeof OutputSchema>;

export function resumeParseStep(deps: { router: Router }): StepDefinition<ResumeParseInput, ResumeParseOutput> {
  return {
    kind: "resume.parse",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ profile_id, file_asset_id }) =>
      // file_asset_id is unique per sha256 (uniqueIndex in schema), so this is
      // effectively (profile_id, sha256) — re-parsing the same file is a no-op.
      `resume.parse:${profile_id}:${file_asset_id}`,
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const file = db.$client
        .prepare("SELECT storage_path, sha256 FROM file_assets WHERE id = ?")
        .get(input.file_asset_id) as { storage_path: string; sha256: string } | undefined;
      if (!file) {
        throw new WorthyfitError("not_found", `file_assets row not found: ${input.file_asset_id}`);
      }
      const resumeText = readFileSync(file.storage_path, "utf-8");
      const input_hash = createHash("sha256").update(resumeText).digest("hex");

      // Placeholder identity for the PII guard. Bypass is true for resume.parse only.
      const identity = {
        full_name: "",
        email: { value: "", sensitive: true },
        phone: { value: "", sensitive: true },
        address: { value: "", sensitive: true },
        links: [] as { value: string; sensitive: boolean }[],
      };

      const r = await deps.router.invoke({
        purpose: "resume.parse",
        tier: "cheap",
        prompt_version: RESUME_PARSE_PROMPT_VERSION,
        prompt: buildResumeParsePrompt(resumeText),
        input_hash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity,
        bypass_for_resume_parse: true,
      });

      const parsed = CareerAssetProfile.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(
          `resume.parse output did not match CareerAssetProfile: ${parsed.error.message}`,
        );
      }

      const existing = db.$client
        .prepare("SELECT profile_version FROM career_profiles WHERE id = ?")
        .get(input.profile_id) as { profile_version: number } | undefined;

      const profile_version = existing ? existing.profile_version + 1 : 1;
      const now = new Date().toISOString();
      const parser_model = r.model;
      // Hoist the canonical parsed_json string once so the column write and
      // the spec §4.2 resume.normalize idempotency-key hash share one form.
      const parsedJson = JSON.stringify(parsed.data);

      if (existing) {
        db.$client.prepare(`
          UPDATE career_profiles SET
            parsed_json=@parsed,
            parser_prompt_version=@pv,
            parser_model=@model,
            parser_cost_usd=parser_cost_usd + @cost,
            profile_version=@ver,
            raw_resume_text=@text,
            updated_at=@now
          WHERE id=@id
        `).run({
          id: input.profile_id,
          parsed: parsedJson,
          pv: RESUME_PARSE_PROMPT_VERSION,
          model: parser_model,
          cost: r.cost_usd,
          ver: profile_version,
          text: resumeText,
          now,
        });
      } else {
        db.$client.prepare(`
          INSERT INTO career_profiles (
            id, user_id, profile_version, raw_resume_text, parsed_json,
            parser_prompt_version, parser_model, parser_cost_usd, created_at, updated_at
          ) VALUES (
            @id, @user, 1, @text, @parsed, @pv, @model, @cost, @now, @now
          )
        `).run({
          id: input.profile_id,
          user: input.user_id,
          text: resumeText,
          parsed: parsedJson,
          pv: RESUME_PARSE_PROMPT_VERSION,
          model: parser_model,
          cost: r.cost_usd,
          now,
        });
      }

      // Chain resume.normalize so /onboard's asset-review surface lights up
      // once parse completes. enqueueJob uses INSERT OR IGNORE on the
      // idempotency_key — re-running resume.parse with unchanged bytes is
      // a no-op for the normalize side.
      const parsedJsonHash = createHash("sha256").update(parsedJson).digest("hex");
      await enqueueJob({
        kind: "resume.normalize",
        input: { profile_id: input.profile_id },
        idempotency_key: `resume.normalize:${input.profile_id}:${parsedJsonHash}`,
        request_id: ctx.request_id,
      });

      return {
        output: {
          profile_id: input.profile_id,
          profile_version,
          parser_prompt_version: RESUME_PARSE_PROMPT_VERSION,
          parser_model,
        },
        cost_usd: r.cost_usd,
      };
    },
  };
}
