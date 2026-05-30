import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function writeResumeParseFixture(rootDir: string, inputHash: string): void {
  mkdirSync(rootDir, { recursive: true });
  writeFileSync(
    join(rootDir, `resume.parse__${inputHash}.json`),
    JSON.stringify({
      output: {
        identity: {
          full_name: "Test User",
          email: { value: "test@example.com", sensitive: true },
          phone: { value: "+1 555 0000", sensitive: true },
          address: { value: "Remote", sensitive: true },
          links: [{ value: "https://github.com/test", sensitive: false }],
        },
        summary: "Engineer with 5 years experience.",
        projects: [{ title: "p", body: "b", tags: ["typescript"] }],
        experiences: [
          { employer: "Acme", title: "SWE", start: "2020-01", end: "2024-12", body: "owned X" },
        ],
        proof_points: ["open-source maintainer"],
        skills: ["typescript", "postgres"],
        preferences: { remote_only: true, locations: ["Remote-US"] },
        constraints: { visa_required: false },
      },
      tokens_in: 1200,
      tokens_out: 300,
    }),
  );
}
