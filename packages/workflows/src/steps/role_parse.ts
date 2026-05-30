import { createHash } from "node:crypto";
import { z } from "zod";
import { SchemaValidationError, WorthyfitError } from "@worthyfit/shared";
import { openDb } from "@worthyfit/db";
import type { Router } from "@worthyfit/ai";
import type { StepDefinition } from "../step.js";
import {
  ROLE_PARSE_PROMPT_VERSION,
  buildRoleParsePrompt,
  RoleParsedJson,
} from "../prompts/role_parse.js";

const InputSchema = z.object({ role_id: z.string().min(1) });
const OutputSchema = z.object({ role_id: z.string(), jd_text_hash: z.string() });
type RoleParseInput = z.infer<typeof InputSchema>;
type RoleParseOutput = z.infer<typeof OutputSchema>;

const PLACEHOLDER_IDENTITY = {
  full_name: "",
  email: { value: "", sensitive: true },
  phone: { value: "", sensitive: true },
  address: { value: "", sensitive: true },
  links: [] as { value: string; sensitive: boolean }[],
};

export function roleParseStep(deps: { router: Router }): StepDefinition<RoleParseInput, RoleParseOutput> {
  return {
    kind: "role.parse",
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    tierHint: "cheap",
    idempotencyKey: ({ role_id }) => {
      const row = openDb().$client
        .prepare("SELECT jd_text FROM roles WHERE id = ?")
        .get(role_id) as { jd_text: string } | undefined;
      if (!row) return `role.parse:${role_id}:no-role`;
      return `role.parse:${role_id}:${createHash("sha256").update(row.jd_text).digest("hex")}`;
    },
    handler: async ({ input, ctx }) => {
      const db = openDb();
      const row = db.$client
        .prepare("SELECT jd_text FROM roles WHERE id = ?")
        .get(input.role_id) as { jd_text: string } | undefined;
      if (!row) throw new WorthyfitError("not_found", `role not found: ${input.role_id}`);
      const input_hash = createHash("sha256").update(row.jd_text).digest("hex");

      const r = await deps.router.invoke({
        purpose: "role.parse",
        tier: "cheap",
        prompt_version: ROLE_PARSE_PROMPT_VERSION,
        prompt: buildRoleParsePrompt(row.jd_text),
        input_hash,
        request_id: ctx.request_id,
        job_id: ctx.job_id ?? null,
        identity: PLACEHOLDER_IDENTITY,
        bypass_for_resume_parse: false,
      });

      const parsed = RoleParsedJson.safeParse(r.output);
      if (!parsed.success) {
        throw new SchemaValidationError(`role.parse output did not match RoleParsedJson: ${parsed.error.message}`);
      }

      db.$client
        .prepare("UPDATE roles SET jd_parsed_json = ?, seniority = COALESCE(seniority, ?), remote_policy = COALESCE(remote_policy, ?) WHERE id = ?")
        .run(JSON.stringify(parsed.data), parsed.data.seniority, parsed.data.remote_policy, input.role_id);

      return { output: { role_id: input.role_id, jd_text_hash: input_hash }, cost_usd: r.cost_usd };
    },
  };
}
