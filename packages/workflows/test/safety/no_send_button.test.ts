import { describe, it, expect } from "vitest";
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Spec §11.3 safety: no module under apps/web/src may export a "Send" verb
 * or "SendButton" component. A buggy regression that re-introduces a Send
 * surface would red-light this test before reaching production.
 */

const WEB_SRC = join(process.cwd(), "..", "..", "apps", "web", "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) out.push(p);
  }
  return out;
}

const FORBIDDEN = [
  /\bexport\s+(?:async\s+)?function\s+sendOutreach\b/,
  /\bexport\s+(?:async\s+)?function\s+setOutreachSent\b/,
  /\bexport\s+(?:const|function)\s+SendButton\b/,
  // status='sent' literal — should never appear in any TS/TSX file.
  /status\s*[:=]\s*['"]sent['"]/,
];

// Strip // line comments and /* … */ block comments before scanning, so a
// "do not do this" comment doesn't false-positive the literal-'sent' check.
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("safety: no Send surface under apps/web/src", () => {
  it("no module exports sendOutreach / setOutreachSent / SendButton, and no literal status='sent'", () => {
    const files = walk(WEB_SRC);
    expect(files.length).toBeGreaterThan(0);

    const offenders: Array<{ file: string; pattern: string }> = [];
    for (const f of files) {
      const src = stripComments(readFileSync(f, "utf8"));
      for (const pat of FORBIDDEN) {
        if (pat.test(src)) offenders.push({ file: f, pattern: pat.source });
      }
    }
    expect(offenders).toEqual([]);
  });
});
