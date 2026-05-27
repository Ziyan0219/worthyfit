# WorthyFit v0 — Plan 1: Foundation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the foundation packages WorthyFit v0 depends on: pnpm monorepo scaffold, `packages/shared` (Zod schemas + enums + utilities), `packages/db` (Drizzle SQLite schema + atomic job claim + seed loader), and `packages/ai` (env-configurable provider router with GLM + Claude + fixture adapters + mandatory PII guard).

**Architecture:** Single long-lived Node process; pnpm workspaces; Next.js 15 App Router for `apps/web`; SQLite via Drizzle ORM + better-sqlite3 for `packages/db`; provider-agnostic AI tier abstraction in `packages/ai` with GLM-4-Flash as cheap default, Claude Sonnet as strong default, fixture as first-class. See [v0 spec](../specs/2026-05-27-worthyfit-v0-spec.md) §3–§6.6, §11.4, §14 (steps 1–4).

**Tech Stack:** Node 20+, pnpm 9, TypeScript 5.5 strict, Next.js 15, Drizzle ORM, better-sqlite3, Zod 3, Vitest 2, Playwright 1.47, `@anthropic-ai/sdk`, `zai-sdk` (GLM/ZhipuAI), `pdfjs-dist` (deferred to Plan 2).

**End state for Plan 1:** `pnpm install && pnpm test` green from a clean checkout. `pnpm db:migrate && pnpm db:seed:flags` initializes the SQLite file. `pnpm dev` boots a Next.js placeholder page. The AI router routes a call through GLM / Claude / fixture adapters and writes one `ai_invocations` row. The PII guard blocks a prompt containing a raw email. No UI for end users yet; no workflows yet.

**Reference repo layout (from spec §5):**

```
apps/web/                  Next.js App Router app (placeholder in Plan 1)
packages/ai/               Provider router (this plan)
packages/db/               Drizzle SQLite schema + helpers (this plan)
packages/scoring/          Pure rubric functions (Plan 2)
packages/shared/           Zod schemas + enums + utilities (this plan)
packages/workflows/        Step registry + runner (Plan 2)
packages/browser-agent/    Interface stub (deferred indefinitely)
storage/                   File blob root (gitignored; created at runtime)
seed/                      Hand-authored role/company/founder JSON (Plan 4)
```

---

## Phase 0 — Monorepo Scaffold

### Task 1: Initialize pnpm workspace root

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `.gitignore` (append; file exists at repo root only if previously created — check)
- Create: `.nvmrc`
- Create: `tsconfig.base.json`
- Create: `.editorconfig`

- [ ] **Step 1: Create root `package.json`**

```json
{
  "name": "worthyfit",
  "private": true,
  "version": "0.0.0",
  "packageManager": "pnpm@9.12.0",
  "engines": { "node": ">=20.11.0" },
  "scripts": {
    "build": "pnpm -r build",
    "test": "pnpm -r test",
    "test:safety": "pnpm --filter @worthyfit/* test:safety",
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck",
    "dev": "pnpm --filter @worthyfit/web dev",
    "db:migrate": "pnpm --filter @worthyfit/db migrate",
    "db:seed:flags": "pnpm --filter @worthyfit/db seed:flags"
  },
  "devDependencies": {
    "typescript": "5.5.4",
    "vitest": "2.1.1",
    "tsx": "4.19.1",
    "@types/node": "20.16.10"
  }
}
```

- [ ] **Step 2: Create `pnpm-workspace.yaml`**

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

- [ ] **Step 3: Create `.nvmrc`**

```
20.11.0
```

- [ ] **Step 4: Create `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "isolatedModules": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "forceConsistentCasingInFileNames": true,
    "verbatimModuleSyntax": true,
    "exactOptionalPropertyTypes": true
  }
}
```

- [ ] **Step 5: Update `.gitignore`** (append to existing file at repo root; create if absent)

```
node_modules/
.next/
dist/
*.tsbuildinfo
.env
.env.local
storage/
*.db
*.db-shm
*.db-wal
.vitest-cache/
playwright-report/
test-results/
.idea/
.vscode/
.DS_Store
```

- [ ] **Step 6: Create `.editorconfig`**

```
root = true

[*]
indent_style = space
indent_size = 2
end_of_line = lf
charset = utf-8
trim_trailing_whitespace = true
insert_final_newline = true
```

- [ ] **Step 7: Commit**

```bash
git add package.json pnpm-workspace.yaml .nvmrc tsconfig.base.json .gitignore .editorconfig
git commit -m "Initialize pnpm monorepo scaffold (Plan 1 Task 1)"
```

---

### Task 2: Scaffold `packages/shared` skeleton

**Files:**
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/vitest.config.ts`
- Create: `packages/shared/src/index.ts`
- Create: `packages/shared/test/sanity.test.ts`

- [ ] **Step 1: Write the failing sanity test**

`packages/shared/test/sanity.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { VERSION } from "../src/index.js";

describe("@worthyfit/shared", () => {
  it("exports a version constant", () => {
    expect(VERSION).toBe("0.0.0-plan1");
  });
});
```

- [ ] **Step 2: Create package `package.json`**

`packages/shared/package.json`:

```json
{
  "name": "@worthyfit/shared",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit",
    "lint": "echo 'noop'",
    "build": "echo 'noop'"
  },
  "dependencies": {
    "zod": "3.23.8"
  },
  "devDependencies": {
    "typescript": "5.5.4",
    "vitest": "2.1.1"
  }
}
```

- [ ] **Step 3: Create `tsconfig.json`**

`packages/shared/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist",
    "types": ["node"]
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}
```

- [ ] **Step 4: Create `vitest.config.ts`**

`packages/shared/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
```

- [ ] **Step 5: Create initial `src/index.ts`**

```ts
export const VERSION = "0.0.0-plan1";
```

- [ ] **Step 6: Install and verify**

Run:

```bash
pnpm install
pnpm --filter @worthyfit/shared test
```

Expected: One passing test.

- [ ] **Step 7: Commit**

```bash
git add packages/shared
git commit -m "Scaffold packages/shared (Plan 1 Task 2)"
```

---

### Task 3: Scaffold `packages/db`, `packages/ai`, `packages/scoring`, `packages/workflows` skeletons

**Files:**
- Create: `packages/db/{package.json,tsconfig.json,vitest.config.ts,src/index.ts,test/sanity.test.ts}`
- Create: `packages/ai/{package.json,tsconfig.json,vitest.config.ts,src/index.ts,test/sanity.test.ts}`
- Create: `packages/scoring/{package.json,tsconfig.json,vitest.config.ts,src/index.ts,test/sanity.test.ts}`
- Create: `packages/workflows/{package.json,tsconfig.json,vitest.config.ts,src/index.ts,test/sanity.test.ts}`

These four packages get the same skeleton as Task 2 but pointed at their own names. They depend on `@worthyfit/shared` (workspace).

- [ ] **Step 1: For each of `db`, `ai`, `scoring`, `workflows`, create `package.json`** with `name: "@worthyfit/<pkg>"`, the same `scripts` and `devDependencies` as Task 2, and add `"@worthyfit/shared": "workspace:*"` to `dependencies`.

Example `packages/db/package.json`:

```json
{
  "name": "@worthyfit/db",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit",
    "lint": "echo 'noop'",
    "build": "echo 'noop'"
  },
  "dependencies": {
    "@worthyfit/shared": "workspace:*",
    "zod": "3.23.8"
  },
  "devDependencies": {
    "typescript": "5.5.4",
    "vitest": "2.1.1"
  }
}
```

Same shape for `ai`, `scoring`, `workflows`. The `ai` package additionally lists in `dependencies`: `"@worthyfit/db": "workspace:*"`.

- [ ] **Step 2: Create `tsconfig.json` for each** (identical to Task 2's pattern).

- [ ] **Step 3: Create `vitest.config.ts` for each** (identical to Task 2's pattern).

- [ ] **Step 4: Create `src/index.ts` for each** with placeholder export:

```ts
export const VERSION = "0.0.0-plan1";
```

- [ ] **Step 5: Create `test/sanity.test.ts` for each** mirroring Task 2's test.

- [ ] **Step 6: Run all tests**

```bash
pnpm install
pnpm test
```

Expected: 5 packages, 5 passing tests.

- [ ] **Step 7: Commit**

```bash
git add packages/
git commit -m "Scaffold remaining package skeletons (Plan 1 Task 3)"
```

---

### Task 4: Scaffold `apps/web` Next.js placeholder

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/next.config.mjs`
- Create: `apps/web/next-env.d.ts`
- Create: `apps/web/src/app/layout.tsx`
- Create: `apps/web/src/app/page.tsx`
- Create: `apps/web/.env.example`
- Create: `apps/web/playwright.config.ts`
- Create: `apps/web/e2e/smoke.spec.ts`

- [ ] **Step 1: Create `apps/web/package.json`**

```json
{
  "name": "@worthyfit/web",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "echo 'unit tests live in packages/'",
    "test:e2e": "playwright test",
    "typecheck": "tsc --noEmit",
    "lint": "next lint"
  },
  "dependencies": {
    "next": "15.0.0",
    "react": "19.0.0-rc-66855b96-20241106",
    "react-dom": "19.0.0-rc-66855b96-20241106",
    "@worthyfit/shared": "workspace:*",
    "@worthyfit/db": "workspace:*",
    "@worthyfit/ai": "workspace:*"
  },
  "devDependencies": {
    "typescript": "5.5.4",
    "@types/node": "20.16.10",
    "@types/react": "18.3.10",
    "@types/react-dom": "18.3.0",
    "@playwright/test": "1.47.2"
  }
}
```

- [ ] **Step 2: Create `apps/web/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["DOM", "DOM.Iterable", "ES2022"],
    "jsx": "preserve",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "src/**/*.ts", "src/**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Create `next.config.mjs`**

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { typedRoutes: true },
  transpilePackages: ["@worthyfit/shared", "@worthyfit/db", "@worthyfit/ai"],
};
export default nextConfig;
```

- [ ] **Step 4: Create `next-env.d.ts`**

```ts
/// <reference types="next" />
/// <reference types="next/image-types/global" />
```

- [ ] **Step 5: Create placeholder pages**

`apps/web/src/app/layout.tsx`:

```tsx
import type { ReactNode } from "react";

export const metadata = { title: "WorthyFit" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

`apps/web/src/app/page.tsx`:

```tsx
export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <h1>WorthyFit</h1>
      <p data-testid="placeholder">v0 scaffold — Plan 1 complete</p>
    </main>
  );
}
```

- [ ] **Step 6: Create `.env.example`**

```
# Provider bindings (see spec §3.3)
CHEAP_PROVIDER=glm_4_flash
STRONG_PROVIDER=claude_sonnet
WORTHYFIT_LLM_MODE=live

# Provider keys (only required by the providers you select)
ANTHROPIC_API_KEY=
ZHIPU_API_KEY=
OPENAI_API_KEY=

# Operational
DATABASE_URL=file:./storage/worthyfit.db
ADMIN_DEBUG=false
WORTHYFIT_REQUEST_LOG=true
```

- [ ] **Step 7: Create Playwright config + placeholder smoke test**

`apps/web/playwright.config.ts`:

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 0,
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    command: "pnpm dev",
    port: 3000,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
```

`apps/web/e2e/smoke.spec.ts`:

```ts
import { test, expect } from "@playwright/test";

test("home renders placeholder", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("placeholder")).toHaveText(/Plan 1 complete/);
});
```

- [ ] **Step 8: Install and dev-check**

```bash
pnpm install
pnpm dev
# In another shell:
curl -s http://localhost:3000 | head -20
```

Expected: HTML with `Plan 1 complete` text. Stop the dev server.

- [ ] **Step 9: Commit**

```bash
git add apps/web
git commit -m "Scaffold apps/web Next.js placeholder (Plan 1 Task 4)"
```

---

## Phase 1 — packages/shared (Zod schemas + enums + utilities)

### Task 5: Domain enums (decision_status, pipeline_stage, effort_recommendation, etc.)

**Files:**
- Create: `packages/shared/src/enums.ts`
- Create: `packages/shared/test/enums.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/shared/test/enums.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  DecisionStatus,
  PipelineStage,
  EffortRecommendation,
  effortRank,
  minEffort,
  JobStatus,
  AiInvocationStatus,
  OutreachStatus,
} from "../src/enums.js";

describe("enums", () => {
  it("DecisionStatus contains every spec-required value", () => {
    expect(DecisionStatus.options).toEqual([
      "feed",
      "watching",
      "low_cost_apply",
      "deep_apply",
      "skipped",
    ]);
  });

  it("EffortRecommendation contains four imperative values", () => {
    expect(EffortRecommendation.options).toEqual([
      "deep_apply",
      "low_cost_apply",
      "watch",
      "skip",
    ]);
  });

  it("PipelineStage contains eight progression values", () => {
    expect(PipelineStage.options).toEqual([
      "not_started",
      "preparing",
      "applied",
      "follow_up",
      "interview",
      "offer",
      "rejected",
      "closed",
    ]);
  });

  it("effortRank orders skip < watch < low_cost_apply < deep_apply", () => {
    expect(effortRank("skip")).toBeLessThan(effortRank("watch"));
    expect(effortRank("watch")).toBeLessThan(effortRank("low_cost_apply"));
    expect(effortRank("low_cost_apply")).toBeLessThan(effortRank("deep_apply"));
  });

  it("minEffort returns the more restrictive of two efforts", () => {
    expect(minEffort("deep_apply", "watch")).toBe("watch");
    expect(minEffort("watch", "low_cost_apply")).toBe("watch");
    expect(minEffort("low_cost_apply", "deep_apply")).toBe("low_cost_apply");
  });

  it("OutreachStatus has no 'sent' value (spec §11.3, §9.1)", () => {
    expect(OutreachStatus.options).toEqual(["draft", "approved", "discarded"]);
    expect(OutreachStatus.safeParse("sent").success).toBe(false);
  });

  it("JobStatus is the five-state machine", () => {
    expect(JobStatus.options).toEqual([
      "pending",
      "running",
      "completed",
      "failed",
      "dead",
    ]);
  });

  it("AiInvocationStatus includes pii_leak_blocked and schema_invalid", () => {
    expect(AiInvocationStatus.options).toContain("pii_leak_blocked");
    expect(AiInvocationStatus.options).toContain("schema_invalid");
  });
});
```

- [ ] **Step 2: Run test, expect failure**

```bash
pnpm --filter @worthyfit/shared test
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement `packages/shared/src/enums.ts`**

```ts
import { z } from "zod";

export const DecisionStatus = z.enum([
  "feed",
  "watching",
  "low_cost_apply",
  "deep_apply",
  "skipped",
]);
export type DecisionStatus = z.infer<typeof DecisionStatus>;

export const PipelineStage = z.enum([
  "not_started",
  "preparing",
  "applied",
  "follow_up",
  "interview",
  "offer",
  "rejected",
  "closed",
]);
export type PipelineStage = z.infer<typeof PipelineStage>;

export const EffortRecommendation = z.enum([
  "deep_apply",
  "low_cost_apply",
  "watch",
  "skip",
]);
export type EffortRecommendation = z.infer<typeof EffortRecommendation>;

const EFFORT_ORDER: Record<EffortRecommendation, number> = {
  skip: 0,
  watch: 1,
  low_cost_apply: 2,
  deep_apply: 3,
};

export function effortRank(e: EffortRecommendation): number {
  return EFFORT_ORDER[e];
}

export function minEffort(
  a: EffortRecommendation,
  b: EffortRecommendation,
): EffortRecommendation {
  return effortRank(a) < effortRank(b) ? a : b;
}

export const JobStatus = z.enum([
  "pending",
  "running",
  "completed",
  "failed",
  "dead",
]);
export type JobStatus = z.infer<typeof JobStatus>;

export const AiInvocationStatus = z.enum([
  "ok",
  "schema_invalid",
  "api_failed",
  "rate_limited",
  "timeout",
  "pii_leak_blocked",
]);
export type AiInvocationStatus = z.infer<typeof AiInvocationStatus>;

export const AiTier = z.enum(["cheap", "strong"]);
export type AiTier = z.infer<typeof AiTier>;

export const ProviderName = z.enum([
  "glm_4_flash",
  "glm_4_plus",
  "claude_haiku",
  "claude_sonnet",
  "openai_4o_mini",
  "openai_4o",
  "fixture",
]);
export type ProviderName = z.infer<typeof ProviderName>;

export const WorthyfitLlmMode = z.enum(["live", "hybrid", "fixture"]);
export type WorthyfitLlmMode = z.infer<typeof WorthyfitLlmMode>;

export const OutreachStatus = z.enum(["draft", "approved", "discarded"]);
export type OutreachStatus = z.infer<typeof OutreachStatus>;

export const Actor = z.enum(["user", "workflow", "agent"]);
export type Actor = z.infer<typeof Actor>;

export const ProfileAssetKind = z.enum([
  "project",
  "experience",
  "proof_point",
  "skill",
]);
export type ProfileAssetKind = z.infer<typeof ProfileAssetKind>;
```

- [ ] **Step 4: Update `packages/shared/src/index.ts`**

```ts
export const VERSION = "0.0.0-plan1";
export * from "./enums.js";
```

- [ ] **Step 5: Run tests, verify pass**

```bash
pnpm --filter @worthyfit/shared test
```

Expected: 8 passing tests in `enums.test.ts` plus the sanity test.

- [ ] **Step 6: Commit**

```bash
git add packages/shared
git commit -m "Add domain enums + effort ordering helpers (Plan 1 Task 5)"
```

---

### Task 6: `request_id` utility

**Files:**
- Create: `packages/shared/src/request_id.ts`
- Create: `packages/shared/test/request_id.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest";
import { newRequestId, RequestId } from "../src/request_id.js";

describe("request_id", () => {
  it("generates a UUIDv4-shaped string", () => {
    const id = newRequestId();
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("Zod schema accepts only valid UUIDs", () => {
    expect(RequestId.safeParse(newRequestId()).success).toBe(true);
    expect(RequestId.safeParse("not-a-uuid").success).toBe(false);
  });

  it("two calls produce different ids", () => {
    expect(newRequestId()).not.toBe(newRequestId());
  });
});
```

- [ ] **Step 2: Run, expect failure.**

- [ ] **Step 3: Implement**

`packages/shared/src/request_id.ts`:

```ts
import { randomUUID } from "node:crypto";
import { z } from "zod";

export const RequestId = z.string().uuid();
export type RequestId = z.infer<typeof RequestId>;

export function newRequestId(): RequestId {
  return randomUUID();
}
```

- [ ] **Step 4: Re-export from `index.ts`**

```ts
export const VERSION = "0.0.0-plan1";
export * from "./enums.js";
export * from "./request_id.js";
```

- [ ] **Step 5: Run, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/shared
git commit -m "Add request_id utility (Plan 1 Task 6)"
```

---

### Task 7: Error types

**Files:**
- Create: `packages/shared/src/errors.ts`
- Create: `packages/shared/test/errors.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest";
import {
  WorthyfitError,
  SchemaValidationError,
  PiiLeakError,
  AiProviderError,
  DealbreakerError,
  toAuditPayload,
} from "../src/errors.js";

describe("errors", () => {
  it("WorthyfitError carries a code and is instanceof Error", () => {
    const e = new WorthyfitError("generic_failure", "boom", { extra: 1 });
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("generic_failure");
    expect(e.details).toEqual({ extra: 1 });
  });

  it("SchemaValidationError preserves errorField", () => {
    const e = new SchemaValidationError("evidence is required", "evidence");
    expect(e.code).toBe("schema_invalid");
    expect(e.errorField).toBe("evidence");
  });

  it("PiiLeakError code is pii_leak_blocked", () => {
    expect(new PiiLeakError("email leaked", "email").code).toBe(
      "pii_leak_blocked",
    );
  });

  it("AiProviderError carries an upstream status", () => {
    const e = new AiProviderError("rate_limited", "429 from provider");
    expect(e.code).toBe("rate_limited");
  });

  it("DealbreakerError is a categorical no", () => {
    expect(new DealbreakerError("visa").code).toBe("dealbreaker");
  });

  it("toAuditPayload serializes without leaking stack", () => {
    const e = new WorthyfitError("generic_failure", "boom", { secret: "abc" });
    const out = toAuditPayload(e);
    expect(out.code).toBe("generic_failure");
    expect(out.message).toBe("boom");
    expect("stack" in out).toBe(false);
  });
});
```

- [ ] **Step 2: Run, expect failure.**

- [ ] **Step 3: Implement**

```ts
export type ErrorCode =
  | "generic_failure"
  | "schema_invalid"
  | "pii_leak_blocked"
  | "api_failed"
  | "rate_limited"
  | "timeout"
  | "dealbreaker"
  | "not_found"
  | "conflict";

export class WorthyfitError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;
  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "WorthyfitError";
    this.code = code;
    this.details = details;
  }
}

export class SchemaValidationError extends WorthyfitError {
  readonly errorField: string | undefined;
  constructor(message: string, errorField?: string, details?: Record<string, unknown>) {
    super("schema_invalid", message, details);
    this.name = "SchemaValidationError";
    this.errorField = errorField;
  }
}

export class PiiLeakError extends WorthyfitError {
  readonly leakedField: string | undefined;
  constructor(message: string, leakedField?: string) {
    super("pii_leak_blocked", message, { leakedField });
    this.name = "PiiLeakError";
    this.leakedField = leakedField;
  }
}

export class AiProviderError extends WorthyfitError {
  constructor(
    code: Extract<ErrorCode, "api_failed" | "rate_limited" | "timeout">,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(code, message, details);
    this.name = "AiProviderError";
  }
}

export class DealbreakerError extends WorthyfitError {
  constructor(reason: string) {
    super("dealbreaker", `Dealbreaker: ${reason}`, { reason });
    this.name = "DealbreakerError";
  }
}

export function toAuditPayload(e: unknown): Record<string, unknown> {
  if (e instanceof WorthyfitError) {
    return { code: e.code, message: e.message, details: e.details ?? null };
  }
  if (e instanceof Error) {
    return { code: "generic_failure", message: e.message };
  }
  return { code: "generic_failure", message: String(e) };
}
```

- [ ] **Step 4: Re-export.** Append to `index.ts`: `export * from "./errors.js";`

- [ ] **Step 5: Run, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/shared
git commit -m "Add typed error hierarchy with safe audit serialization (Plan 1 Task 7)"
```

---

### Task 8: Xinrong + Huawei rubric schemas

**Files:**
- Create: `packages/shared/src/rubric.ts`
- Create: `packages/shared/test/rubric.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest";
import {
  XinrongDimensionScore,
  XinrongRubric,
  HuaweiQualityScore,
  HuaweiRubric,
  RUBRIC_VERSION,
} from "../src/rubric.js";

describe("Xinrong rubric (Company Future)", () => {
  it("RUBRIC_VERSION is the canonical v0.1.0 string", () => {
    expect(RUBRIC_VERSION).toBe("v0.1.0");
  });

  it("accepts a fully populated rubric and computes 5..15 range conceptually", () => {
    const dim: XinrongDimensionScore = {
      score: 3,
      evidence: ["Public S-1 indicates 1T-level TAM"],
      confidence: 0.8,
      missing_info: [],
    };
    const r = XinrongRubric.parse({
      market: dim,
      team: dim,
      business_model: dim,
      technical_advancement: dim,
      cash_flow: dim,
    });
    const sum =
      r.market.score +
      r.team.score +
      r.business_model.score +
      r.technical_advancement.score +
      r.cash_flow.score;
    expect(sum).toBe(15);
  });

  it("rejects score of 0 or 4", () => {
    const bad = { score: 0, evidence: [], confidence: 0.5, missing_info: [] };
    expect(XinrongDimensionScore.safeParse(bad).success).toBe(false);
    expect(
      XinrongDimensionScore.safeParse({ ...bad, score: 4 }).success,
    ).toBe(false);
  });

  it("requires a score of 1, 2, or 3 only", () => {
    for (const s of [1, 2, 3] as const) {
      expect(
        XinrongDimensionScore.safeParse({
          score: s,
          evidence: ["x"],
          confidence: 0.5,
          missing_info: [],
        }).success,
      ).toBe(true);
    }
  });
});

describe("Huawei rubric (Founder Quality)", () => {
  it("requires reason_higher_not_given on every quality (spec §8.2.2)", () => {
    const baseOk = {
      score: 2,
      evidence: ["evidence string"],
      confidence: 0.7,
      missing_info: [],
      reason_higher_not_given: "no public evidence of cross-domain abstraction",
    } as const;
    const ok = HuaweiRubric.parse({
      initiative: baseOk,
      conceptual_thinking: baseOk,
      influence: baseOk,
      achievement_orientation: baseOk,
      resilience: baseOk,
    });
    expect(ok.initiative.reason_higher_not_given).toBeTypeOf("string");
  });

  it("rejects Huawei quality missing reason_higher_not_given", () => {
    const missing = {
      score: 2,
      evidence: ["x"],
      confidence: 0.5,
      missing_info: [],
    };
    expect(HuaweiQualityScore.safeParse(missing).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run, expect failure.**

- [ ] **Step 3: Implement**

`packages/shared/src/rubric.ts`:

```ts
import { z } from "zod";

export const RUBRIC_VERSION = "v0.1.0" as const;

const Score123 = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const XinrongDimensionScore = z.object({
  score: Score123,
  evidence: z.array(z.string().min(1)),
  confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
});
export type XinrongDimensionScore = z.infer<typeof XinrongDimensionScore>;

export const XinrongRubric = z.object({
  market: XinrongDimensionScore,
  team: XinrongDimensionScore,
  business_model: XinrongDimensionScore,
  technical_advancement: XinrongDimensionScore,
  cash_flow: XinrongDimensionScore,
});
export type XinrongRubric = z.infer<typeof XinrongRubric>;

export function xinrongSum(r: XinrongRubric): number {
  return (
    r.market.score +
    r.team.score +
    r.business_model.score +
    r.technical_advancement.score +
    r.cash_flow.score
  );
}

/** Normalize Xinrong 5..15 sum to 0..100, monotonic. */
export function xinrongNormalized(r: XinrongRubric): number {
  return ((xinrongSum(r) - 5) / 10) * 100;
}

export const HuaweiQualityScore = z.object({
  score: Score123,
  evidence: z.array(z.string().min(1)),
  confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
  reason_higher_not_given: z.string().min(1),
});
export type HuaweiQualityScore = z.infer<typeof HuaweiQualityScore>;

export const HuaweiRubric = z.object({
  initiative: HuaweiQualityScore,
  conceptual_thinking: HuaweiQualityScore,
  influence: HuaweiQualityScore,
  achievement_orientation: HuaweiQualityScore,
  resilience: HuaweiQualityScore,
});
export type HuaweiRubric = z.infer<typeof HuaweiRubric>;

export function huaweiSum(r: HuaweiRubric): number {
  return (
    r.initiative.score +
    r.conceptual_thinking.score +
    r.influence.score +
    r.achievement_orientation.score +
    r.resilience.score
  );
}

export function huaweiNormalized(r: HuaweiRubric): number {
  return ((huaweiSum(r) - 5) / 10) * 100;
}
```

- [ ] **Step 4: Re-export.** Append to `index.ts`: `export * from "./rubric.js";`

- [ ] **Step 5: Run, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/shared
git commit -m "Add Xinrong + Huawei rubric schemas with normalization (Plan 1 Task 8)"
```

---

### Task 9: Career Asset Profile schema with sensitive tagging + `redactProfile`

**Files:**
- Create: `packages/shared/src/profile.ts`
- Create: `packages/shared/test/profile.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest";
import { CareerAssetProfile, redactProfile, isSensitiveLeak } from "../src/profile.js";

describe("CareerAssetProfile schema", () => {
  it("accepts a minimal valid profile", () => {
    const ok = CareerAssetProfile.parse({
      identity: {
        full_name: "Alice Example",
        email: { value: "alice@example.com", sensitive: true },
        phone: { value: "+1 555 0100", sensitive: true },
        address: { value: "Pittsburgh, PA", sensitive: true },
        links: [{ value: "https://github.com/alice", sensitive: false }],
      },
      summary: "Backend engineer with 5 years experience.",
      projects: [{ title: "ProjX", body: "Built a scheduler.", tags: ["go"] }],
      experiences: [
        { employer: "Acme", title: "SWE", start: "2020-01", end: "2024-12", body: "Owned X." },
      ],
      proof_points: ["Open-source maintainer of foo"],
      skills: ["typescript", "postgres"],
      preferences: { remote_only: true, locations: ["Remote-US"] },
      constraints: { visa_required: false },
    });
    expect(ok.identity.email.sensitive).toBe(true);
  });
});

describe("redactProfile", () => {
  it("replaces sensitive scalar values with '[redacted]'", () => {
    const p = {
      identity: {
        full_name: "Alice",
        email: { value: "alice@example.com", sensitive: true },
        phone: { value: "+1 555 0100", sensitive: true },
        address: { value: "Pittsburgh, PA", sensitive: true },
        links: [{ value: "https://github.com/alice", sensitive: false }],
      },
      summary: "Backend engineer",
      projects: [],
      experiences: [],
      proof_points: [],
      skills: [],
      preferences: { remote_only: true, locations: [] },
      constraints: { visa_required: false },
    };
    const redacted = redactProfile(p);
    expect(redacted.identity.email).toBe("[redacted]");
    expect(redacted.identity.phone).toBe("[redacted]");
    expect(redacted.identity.address).toBe("[redacted]");
    // non-sensitive link survives
    expect(redacted.identity.links[0]).toBe("https://github.com/alice");
    // non-identity fields untouched
    expect(redacted.summary).toBe("Backend engineer");
  });
});

describe("isSensitiveLeak", () => {
  it("flags a prompt body containing the raw email", () => {
    const profile = {
      identity: {
        full_name: "Alice",
        email: { value: "alice@example.com", sensitive: true },
        phone: { value: "+1 555 0100", sensitive: true },
        address: { value: "Pittsburgh, PA", sensitive: true },
        links: [],
      },
    } as const;
    const leak = isSensitiveLeak("Please email alice@example.com for X", profile.identity);
    expect(leak.leaked).toBe(true);
    expect(leak.field).toBe("email");
  });

  it("returns leaked=false for clean prompt", () => {
    const profile = {
      identity: {
        full_name: "Alice",
        email: { value: "alice@example.com", sensitive: true },
        phone: { value: "+1 555 0100", sensitive: true },
        address: { value: "Pittsburgh, PA", sensitive: true },
        links: [],
      },
    } as const;
    expect(isSensitiveLeak("Generic prompt body", profile.identity).leaked).toBe(false);
  });
});
```

- [ ] **Step 2: Run, expect failure.**

- [ ] **Step 3: Implement**

`packages/shared/src/profile.ts`:

```ts
import { z } from "zod";

const SensitiveString = z.object({
  value: z.string(),
  sensitive: z.boolean(),
});
export type SensitiveString = z.infer<typeof SensitiveString>;

export const ProfileIdentity = z.object({
  full_name: z.string().min(1),
  email: SensitiveString,
  phone: SensitiveString,
  address: SensitiveString,
  links: z.array(SensitiveString),
});
export type ProfileIdentity = z.infer<typeof ProfileIdentity>;

export const CareerAssetProfile = z.object({
  identity: ProfileIdentity,
  summary: z.string(),
  projects: z.array(
    z.object({
      title: z.string(),
      body: z.string(),
      tags: z.array(z.string()),
    }),
  ),
  experiences: z.array(
    z.object({
      employer: z.string(),
      title: z.string(),
      start: z.string(),
      end: z.string().nullable().optional(),
      body: z.string(),
    }),
  ),
  proof_points: z.array(z.string()),
  skills: z.array(z.string()),
  preferences: z.object({
    remote_only: z.boolean(),
    locations: z.array(z.string()),
  }),
  constraints: z.object({
    visa_required: z.boolean(),
  }),
});
export type CareerAssetProfile = z.infer<typeof CareerAssetProfile>;

export type RedactedIdentity = {
  full_name: string;
  email: string;
  phone: string;
  address: string;
  links: string[];
};

export type RedactedProfile = Omit<CareerAssetProfile, "identity"> & {
  identity: RedactedIdentity;
};

export function redactProfile(p: CareerAssetProfile): RedactedProfile {
  const id = p.identity;
  const redactScalar = (s: SensitiveString): string =>
    s.sensitive ? "[redacted]" : s.value;
  return {
    ...p,
    identity: {
      full_name: id.full_name,
      email: redactScalar(id.email),
      phone: redactScalar(id.phone),
      address: redactScalar(id.address),
      links: id.links.map((l) => (l.sensitive ? "[redacted]" : l.value)),
    },
  };
}

export type LeakResult =
  | { leaked: false }
  | { leaked: true; field: "email" | "phone" | "address" };

export function isSensitiveLeak(promptBody: string, id: ProfileIdentity): LeakResult {
  const checks: Array<{ field: "email" | "phone" | "address"; raw: string }> = [
    { field: "email", raw: id.email.value },
    { field: "phone", raw: id.phone.value },
    { field: "address", raw: id.address.value },
  ];
  for (const c of checks) {
    if (id[c.field].sensitive && c.raw.length > 0 && promptBody.includes(c.raw)) {
      return { leaked: true, field: c.field };
    }
  }
  return { leaked: false };
}
```

- [ ] **Step 4: Re-export.** Append to `index.ts`: `export * from "./profile.js";`

- [ ] **Step 5: Run, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/shared
git commit -m "Add CareerAssetProfile schema + redactProfile + PII leak detector (Plan 1 Task 9)"
```

---

### Task 10: Outreach + opportunity-score + thesis schemas

**Files:**
- Create: `packages/shared/src/outreach.ts`
- Create: `packages/shared/src/opportunity_score.ts`
- Create: `packages/shared/src/thesis.ts`
- Create: `packages/shared/test/outreach.test.ts`
- Create: `packages/shared/test/opportunity_score.test.ts`
- Modify: `packages/shared/src/index.ts`

- [ ] **Step 1: Write failing tests**

`packages/shared/test/outreach.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { OutreachDraft, OutreachKind } from "../src/outreach.js";
import { OutreachStatus } from "../src/enums.js";

describe("Outreach schemas", () => {
  it("OutreachKind has three values", () => {
    expect(OutreachKind.options).toEqual([
      "cold_email",
      "linkedin_note",
      "follow_up",
    ]);
  });

  it("OutreachDraft rejects status='sent' (spec §11.3)", () => {
    const bad = OutreachDraft.safeParse({
      kind: "cold_email",
      subject: "Hi",
      body: "Body",
      status: "sent",
    });
    expect(bad.success).toBe(false);
  });

  it("OutreachDraft accepts status='draft'", () => {
    const ok = OutreachDraft.parse({
      kind: "cold_email",
      subject: "Hi",
      body: "Body",
      status: "draft",
    });
    expect(ok.status).toBe("draft");
    expect(OutreachStatus.options.includes(ok.status)).toBe(true);
  });
});
```

`packages/shared/test/opportunity_score.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  OpportunityScoreSubsection,
  OpportunityScoreRow,
} from "../src/opportunity_score.js";

describe("OpportunityScore schemas", () => {
  it("subsection requires score + evidence + confidence + missing_info", () => {
    expect(
      OpportunityScoreSubsection.safeParse({
        score_100: 67,
        evidence: ["matches required Go skill"],
        confidence: 0.7,
        missing_info: [],
      }).success,
    ).toBe(true);

    expect(
      OpportunityScoreSubsection.safeParse({
        score_100: 67,
        confidence: 0.7,
        missing_info: [],
      }).success,
    ).toBe(false);
  });

  it("OpportunityScoreRow demands rubric/schema/prompt versions", () => {
    const partial = { rubric_version: "v0.1.0" };
    expect(OpportunityScoreRow.safeParse(partial).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run, expect failures.**

- [ ] **Step 3: Implement**

`packages/shared/src/outreach.ts`:

```ts
import { z } from "zod";
import { OutreachStatus } from "./enums.js";

export const OutreachKind = z.enum(["cold_email", "linkedin_note", "follow_up"]);
export type OutreachKind = z.infer<typeof OutreachKind>;

export const OutreachDraft = z.object({
  kind: OutreachKind,
  subject: z.string(),
  body: z.string().min(1),
  status: OutreachStatus,
});
export type OutreachDraft = z.infer<typeof OutreachDraft>;
```

`packages/shared/src/opportunity_score.ts`:

```ts
import { z } from "zod";
import { XinrongRubric, HuaweiRubric } from "./rubric.js";
import { EffortRecommendation } from "./enums.js";

export const OpportunityScoreSubsection = z.object({
  score_100: z.number().min(0).max(100),
  evidence: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
});
export type OpportunityScoreSubsection = z.infer<typeof OpportunityScoreSubsection>;

export const RiskFlag = z.object({
  kind: z.enum([
    "xinrong_sum_lt_9",
    "xinrong_sum_lt_12",
    "missing_required_evidence",
    "risk_penalty_severe",
    "risk_penalty_high",
    "low_overall_confidence",
    "dealbreaker",
    "ai_failure",
  ]),
  detail: z.string(),
});
export type RiskFlag = z.infer<typeof RiskFlag>;

export const OpportunityScoreRow = z.object({
  rubric_version: z.string(),
  scoring_schema_version: z.string(),
  prompt_version: z.string(),

  company_future_raw: XinrongRubric.nullable(),
  company_future_score_100: z.number().min(0).max(100).nullable(),
  founder_quality_raw: HuaweiRubric.nullable(),
  founder_quality_score_100: z.number().min(0).max(100).nullable(),

  role_fit: OpportunityScoreSubsection,
  user_differentiation: OpportunityScoreSubsection,
  application_leverage: OpportunityScoreSubsection,
  risk_penalty: OpportunityScoreSubsection,

  overall_confidence: z.number().min(0).max(1),
  missing_info: z.array(z.string()),
  risk_flags: z.array(RiskFlag),

  final_score: z.number(),
  effort_recommendation: EffortRecommendation,

  cheap_model: z.string(),
  strong_model: z.string(),
  total_cost_usd: z.number().nonnegative(),
});
export type OpportunityScoreRow = z.infer<typeof OpportunityScoreRow>;
```

`packages/shared/src/thesis.ts`:

```ts
import { z } from "zod";

export const ThesisSections = z.object({
  why_worthy: z.string().min(1),
  risks: z.string().min(1),
  effort_reasoning: z.string().min(1),
});
export type ThesisSections = z.infer<typeof ThesisSections>;
```

- [ ] **Step 4: Re-export all three from `index.ts`.**

- [ ] **Step 5: Run, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/shared
git commit -m "Add outreach + opportunity-score + thesis schemas (Plan 1 Task 10)"
```

---

## Phase 2 — packages/db (Drizzle SQLite)

### Task 11: Drizzle config + better-sqlite3 setup + connection singleton

**Files:**
- Modify: `packages/db/package.json` (add dependencies)
- Create: `packages/db/drizzle.config.ts`
- Create: `packages/db/src/client.ts`
- Create: `packages/db/test/client.test.ts`

- [ ] **Step 1: Update `package.json` dependencies**

Add to `packages/db/package.json`:

```json
"dependencies": {
  "@worthyfit/shared": "workspace:*",
  "better-sqlite3": "11.3.0",
  "drizzle-orm": "0.34.0",
  "zod": "3.23.8"
},
"devDependencies": {
  "@types/better-sqlite3": "7.6.11",
  "drizzle-kit": "0.25.0",
  "typescript": "5.5.4",
  "vitest": "2.1.1"
}
```

And update `scripts.migrate`:

```json
"migrate": "drizzle-kit migrate"
```

- [ ] **Step 2: Write the failing test**

`packages/db/test/client.test.ts`:

```ts
import { describe, it, expect, afterEach } from "vitest";
import { unlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, closeDb } from "../src/client.js";

const tmpFile = () => join(tmpdir(), `wf-client-test-${Date.now()}-${Math.random()}.db`);

describe("openDb", () => {
  const created: string[] = [];
  afterEach(() => {
    closeDb();
    for (const f of created) {
      if (existsSync(f)) unlinkSync(f);
    }
    created.length = 0;
  });

  it("opens a fresh SQLite file with WAL journaling", () => {
    const path = tmpFile();
    created.push(path);
    const db = openDb({ path });
    const row = db.$client.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
    expect(row.journal_mode.toLowerCase()).toBe("wal");
  });

  it("returns the same handle on repeated calls (singleton)", () => {
    const path = tmpFile();
    created.push(path);
    const a = openDb({ path });
    const b = openDb({ path });
    expect(a).toBe(b);
  });
});
```

- [ ] **Step 3: Install deps and run, expect failure**

```bash
pnpm install
pnpm --filter @worthyfit/db test
```

Expected: module-not-found.

- [ ] **Step 4: Implement**

`packages/db/drizzle.config.ts`:

```ts
import type { Config } from "drizzle-kit";

export default {
  schema: "./src/schema.ts",
  out: "./drizzle",
  dialect: "sqlite",
  dbCredentials: { url: process.env.DATABASE_URL ?? "file:./storage/worthyfit.db" },
} satisfies Config;
```

`packages/db/src/client.ts`:

```ts
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

let _instance: BetterSQLite3Database | null = null;

export type OpenOptions = { path?: string };

function resolvePath(opts?: OpenOptions): string {
  const fromOpts = opts?.path;
  const fromEnv = (process.env.DATABASE_URL ?? "").replace(/^file:/, "");
  return fromOpts ?? fromEnv ?? "./storage/worthyfit.db";
}

export function openDb(opts?: OpenOptions): BetterSQLite3Database {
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
```

`packages/db/src/index.ts`:

```ts
export const VERSION = "0.0.0-plan1";
export * from "./client.js";
```

- [ ] **Step 5: Run, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/db
git commit -m "Add Drizzle + better-sqlite3 client singleton with WAL (Plan 1 Task 11)"
```

---

### Task 12: Full Drizzle schema (all v0 tables)

**Files:**
- Create: `packages/db/src/schema.ts`
- Create: `packages/db/test/schema.test.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/db/test/schema.test.ts`:

```ts
import { describe, it, expect, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { openDb, closeDb } from "../src/client.js";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const fresh = () => join(tmpdir(), `wf-schema-test-${Date.now()}-${Math.random()}.db`);

const expectedTables = [
  "users",
  "career_profiles",
  "profile_assets",
  "file_assets",
  "companies",
  "founders",
  "roles",
  "opportunities",
  "opportunity_scores",
  "theses",
  "connection_targets",
  "outreach_messages",
  "application_packages",
  "pipeline_events",
  "jobs",
  "audit_logs",
  "ai_invocations",
  "runtime_flags",
];

describe("schema", () => {
  let path: string;
  afterEach(() => {
    closeDb();
    if (path && existsSync(path)) unlinkSync(path);
  });

  it("applying migrations yields every spec-required table", () => {
    path = fresh();
    const db = openDb({ path });
    migrate(db, { migrationsFolder: "./drizzle" });
    const rows = db.$client
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all() as Array<{ name: string }>;
    const names = rows.map((r) => r.name).filter((n) => !n.startsWith("__"));
    for (const t of expectedTables) {
      expect(names, `missing table ${t}`).toContain(t);
    }
  });

  it("outreach_messages.status CHECK excludes 'sent'", () => {
    path = fresh();
    const db = openDb({ path });
    migrate(db, { migrationsFolder: "./drizzle" });
    const tableSql = (
      db.$client
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='outreach_messages'")
        .get() as { sql: string }
    ).sql;
    // The CHECK constraint should mention draft/approved/discarded but not 'sent'
    expect(tableSql).not.toMatch(/'sent'/);
    expect(tableSql).toMatch(/'draft'/);
  });
});
```

- [ ] **Step 2: Run, expect failure (schema/migrations don't exist).**

- [ ] **Step 3: Implement schema**

`packages/db/src/schema.ts`:

```ts
import { sqliteTable, text, integer, real, primaryKey, uniqueIndex, index } from "drizzle-orm/sqlite-core";

const ts = () => text("created_at").notNull().$defaultFn(() => new Date().toISOString());

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  created_at: ts(),
});

export const file_assets = sqliteTable("file_assets", {
  id: text("id").primaryKey(),
  kind: text("kind", { enum: ["resume_pdf", "generated_artifact"] }).notNull(),
  sha256: text("sha256").notNull(),
  storage_path: text("storage_path").notNull(),
  bytes_size: integer("bytes_size").notNull(),
  created_at: ts(),
}, (t) => ({
  uniq: uniqueIndex("file_assets_sha256_uniq").on(t.sha256),
}));

export const career_profiles = sqliteTable("career_profiles", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull().references(() => users.id),
  profile_version: integer("profile_version").notNull().default(1),
  raw_resume_text: text("raw_resume_text").notNull(),
  parsed_json: text("parsed_json").notNull(), // Zod-validated CareerAssetProfile
  parser_prompt_version: text("parser_prompt_version").notNull(),
  parser_model: text("parser_model").notNull(),
  parser_cost_usd: real("parser_cost_usd").notNull().default(0),
  created_at: ts(),
  updated_at: text("updated_at").notNull(),
});

export const profile_assets = sqliteTable("profile_assets", {
  id: text("id").primaryKey(),
  profile_id: text("profile_id").notNull().references(() => career_profiles.id),
  kind: text("kind", { enum: ["project", "experience", "proof_point", "skill"] }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  normalized_tags: text("normalized_tags").notNull(), // JSON string[]
  user_confirmed_at: text("user_confirmed_at"),
  created_at: ts(),
});

export const companies = sqliteTable("companies", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  website: text("website"),
  stage: text("stage"),
  sector: text("sector"),
  summary: text("summary"),
  last_enriched_at: text("last_enriched_at"),
  future_score_cache_json: text("future_score_cache_json"),
});

export const founders = sqliteTable("founders", {
  id: text("id").primaryKey(),
  company_id: text("company_id").notNull().references(() => companies.id),
  name: text("name").notNull(),
  linkedin: text("linkedin"),
  signal_notes: text("signal_notes"),
  quality_score_cache_json: text("quality_score_cache_json"),
});

export const roles = sqliteTable("roles", {
  id: text("id").primaryKey(),
  company_id: text("company_id").notNull().references(() => companies.id),
  title: text("title").notNull(),
  jd_text: text("jd_text").notNull(),
  jd_parsed_json: text("jd_parsed_json"),
  seniority: text("seniority"),
  location: text("location"),
  remote_policy: text("remote_policy"),
  posted_at: text("posted_at"),
  source: text("source").notNull().default("seed"),
});

export const opportunities = sqliteTable("opportunities", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull().references(() => users.id),
  role_id: text("role_id").notNull().references(() => roles.id),
  decision_status: text("decision_status", {
    enum: ["feed", "watching", "low_cost_apply", "deep_apply", "skipped"],
  }).notNull().default("feed"),
  pipeline_stage: text("pipeline_stage", {
    enum: ["not_started", "preparing", "applied", "follow_up", "interview", "offer", "rejected", "closed"],
  }).notNull().default("not_started"),
  effort_recommendation: text("effort_recommendation", {
    enum: ["deep_apply", "low_cost_apply", "watch", "skip"],
  }),
  created_at: ts(),
  updated_at: text("updated_at").notNull(),
}, (t) => ({
  uniq_user_role: uniqueIndex("opportunities_user_role_uniq").on(t.user_id, t.role_id),
}));

export const opportunity_scores = sqliteTable("opportunity_scores", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  rubric_version: text("rubric_version").notNull(),
  scoring_schema_version: text("scoring_schema_version").notNull(),
  prompt_version: text("prompt_version").notNull(),
  company_future_raw_json: text("company_future_raw_json"),
  company_future_score_100: real("company_future_score_100"),
  founder_quality_raw_json: text("founder_quality_raw_json"),
  founder_quality_score_100: real("founder_quality_score_100"),
  role_fit_json: text("role_fit_json").notNull(),
  user_diff_json: text("user_diff_json").notNull(),
  app_leverage_json: text("app_leverage_json").notNull(),
  risk_penalty_json: text("risk_penalty_json").notNull(),
  overall_confidence: real("overall_confidence").notNull(),
  missing_info_json: text("missing_info_json").notNull(),
  risk_flags_json: text("risk_flags_json").notNull(),
  final_score: real("final_score").notNull(),
  effort_recommendation: text("effort_recommendation", {
    enum: ["deep_apply", "low_cost_apply", "watch", "skip"],
  }).notNull(),
  cheap_model: text("cheap_model").notNull(),
  strong_model: text("strong_model").notNull(),
  total_cost_usd: real("total_cost_usd").notNull().default(0),
  created_at: ts(),
});

export const theses = sqliteTable("theses", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  sections_json: text("sections_json").notNull(),
  prompt_version: text("prompt_version").notNull(),
  model: text("model").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  confidence: real("confidence").notNull(),
  created_at: ts(),
});

export const connection_targets = sqliteTable("connection_targets", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  company_id: text("company_id").notNull().references(() => companies.id),
  name: text("name").notNull(),
  role_title: text("role_title"),
  channel: text("channel", { enum: ["email", "linkedin", "unknown"] }).notNull(),
  source_url: text("source_url"),
  relevance_reason: text("relevance_reason").notNull(),
  confidence: real("confidence").notNull(),
  prompt_version: text("prompt_version").notNull(),
  model: text("model").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  created_at: ts(),
});

// CRITICAL: status enum excludes 'sent'. This is the v0 auto-submit block.
export const outreach_messages = sqliteTable("outreach_messages", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  target_id: text("target_id").notNull().references(() => connection_targets.id),
  kind: text("kind", { enum: ["cold_email", "linkedin_note", "follow_up"] }).notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status", { enum: ["draft", "approved", "discarded"] }).notNull().default("draft"),
  prompt_version: text("prompt_version").notNull(),
  model: text("model").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  created_at: ts(),
});

export const application_packages = sqliteTable("application_packages", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  resume_json: text("resume_json").notNull(),
  cover_letter: text("cover_letter").notNull(),
  application_answers_json: text("application_answers_json").notNull(),
  review_checklist_json: text("review_checklist_json").notNull(),
  prompt_version: text("prompt_version").notNull(),
  model: text("model").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  created_at: ts(),
});

export const pipeline_events = sqliteTable("pipeline_events", {
  id: text("id").primaryKey(),
  opportunity_id: text("opportunity_id").notNull().references(() => opportunities.id),
  kind: text("kind").notNull(),
  payload_json: text("payload_json").notNull(),
  request_id: text("request_id").notNull(),
  created_at: ts(),
});

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  input_json: text("input_json").notNull(),
  status: text("status", {
    enum: ["pending", "running", "completed", "failed", "dead"],
  }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  max_attempts: integer("max_attempts").notNull().default(3),
  priority: integer("priority").notNull().default(0),
  available_at: text("available_at"),
  next_attempt_at: text("next_attempt_at"),
  locked_at: text("locked_at"),
  locked_until: text("locked_until"),
  worker_id: text("worker_id"),
  idempotency_key: text("idempotency_key").notNull(),
  last_error: text("last_error"),
  request_id: text("request_id").notNull(),
  cost_usd: real("cost_usd").notNull().default(0),
  created_at: ts(),
  started_at: text("started_at"),
  completed_at: text("completed_at"),
}, (t) => ({
  uniq_idem: uniqueIndex("jobs_idempotency_key_uniq").on(t.idempotency_key),
  by_status_next: index("jobs_status_next").on(t.status, t.next_attempt_at),
}));

export const audit_logs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  actor: text("actor", { enum: ["user", "workflow", "agent"] }).notNull(),
  action: text("action").notNull(),
  target_kind: text("target_kind").notNull(),
  target_id: text("target_id").notNull(),
  payload_json: text("payload_json").notNull(),
  request_id: text("request_id").notNull(),
  created_at: ts(),
}, (t) => ({
  by_request: index("audit_logs_request_id").on(t.request_id),
}));

export const ai_invocations = sqliteTable("ai_invocations", {
  id: text("id").primaryKey(),
  job_id: text("job_id"),
  purpose: text("purpose").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  tier: text("tier", { enum: ["cheap", "strong"] }).notNull(),
  prompt_version: text("prompt_version").notNull(),
  input_hash: text("input_hash").notNull(),
  output_json: text("output_json"),
  status: text("status", {
    enum: ["ok", "schema_invalid", "api_failed", "rate_limited", "timeout", "pii_leak_blocked"],
  }).notNull(),
  tokens_in: integer("tokens_in").notNull().default(0),
  tokens_out: integer("tokens_out").notNull().default(0),
  cost_usd: real("cost_usd").notNull().default(0),
  latency_ms: integer("latency_ms").notNull().default(0),
  error: text("error"),
  error_field: text("error_field"),
  request_id: text("request_id").notNull(),
  created_at: ts(),
}, (t) => ({
  by_request: index("ai_invocations_request_id").on(t.request_id),
}));

export const runtime_flags = sqliteTable("runtime_flags", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updated_at: text("updated_at").notNull(),
});
```

- [ ] **Step 4: Generate migration**

```bash
cd packages/db
pnpm exec drizzle-kit generate
```

This creates `packages/db/drizzle/0000_*.sql`. Inspect it briefly.

- [ ] **Step 5: Run tests, expect pass**

```bash
cd ../..
pnpm --filter @worthyfit/db test
```

- [ ] **Step 6: Commit**

```bash
git add packages/db
git commit -m "Add full Drizzle schema for v0 with auto-submit-blocking enum (Plan 1 Task 12)"
```

---

### Task 13: Atomic job claim helper

**Files:**
- Create: `packages/db/src/jobs.ts`
- Create: `packages/db/test/jobs.test.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/db/test/jobs.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";
import { enqueueJob, claimNextJob, recoverStaleJobs } from "../src/jobs.js";

let path: string;

beforeEach(() => {
  path = join(tmpdir(), `wf-jobs-test-${Date.now()}-${Math.random()}.db`);
  const db = openDb({ path });
  migrate(db, { migrationsFolder: "./drizzle" });
});

afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

describe("enqueueJob + claimNextJob", () => {
  it("enqueue then claim returns the same row", async () => {
    const job = await enqueueJob({
      kind: "resume.parse",
      input: { profile_id: "p1", file_asset_id: "fa1" },
      idempotency_key: "resume.parse:p1:hash1",
      request_id: randomUUID(),
    });
    const claimed = await claimNextJob({ worker_id: "w1", lock_for_ms: 60_000 });
    expect(claimed?.id).toBe(job.id);
    expect(claimed?.status).toBe("running");
  });

  it("INSERT OR IGNORE makes second enqueue a no-op", async () => {
    const a = await enqueueJob({
      kind: "x", input: {}, idempotency_key: "k1", request_id: randomUUID(),
    });
    const b = await enqueueJob({
      kind: "x", input: {}, idempotency_key: "k1", request_id: randomUUID(),
    });
    expect(b.id).toBe(a.id);
  });

  it("claim respects priority DESC then id ASC", async () => {
    await enqueueJob({ kind: "a", input: {}, idempotency_key: "ka", priority: 0, request_id: randomUUID() });
    const hi = await enqueueJob({
      kind: "b", input: {}, idempotency_key: "kb", priority: 5, request_id: randomUUID(),
    });
    const claimed = await claimNextJob({ worker_id: "w1", lock_for_ms: 60_000 });
    expect(claimed?.id).toBe(hi.id);
  });

  it("no pending job → claim returns null", async () => {
    const c = await claimNextJob({ worker_id: "w1", lock_for_ms: 60_000 });
    expect(c).toBeNull();
  });

  it("recoverStaleJobs resets jobs whose lock has expired", async () => {
    await enqueueJob({
      kind: "x", input: {}, idempotency_key: "k1", request_id: randomUUID(),
    });
    const claimed = await claimNextJob({ worker_id: "w1", lock_for_ms: -1 });
    expect(claimed?.status).toBe("running");
    const n = await recoverStaleJobs();
    expect(n).toBe(1);
    const back = await claimNextJob({ worker_id: "w2", lock_for_ms: 60_000 });
    expect(back?.id).toBe(claimed?.id);
  });
});
```

- [ ] **Step 2: Run, expect failure.**

- [ ] **Step 3: Implement**

`packages/db/src/jobs.ts`:

```ts
import { randomUUID } from "node:crypto";
import { openDb } from "./client.js";

export type EnqueueInput = {
  kind: string;
  input: unknown;
  idempotency_key: string;
  request_id: string;
  priority?: number;
  max_attempts?: number;
  available_at?: string | null;
};

export type JobRow = {
  id: string;
  kind: string;
  input_json: string;
  status: string;
  attempts: number;
  max_attempts: number;
  priority: number;
  available_at: string | null;
  next_attempt_at: string | null;
  locked_at: string | null;
  locked_until: string | null;
  worker_id: string | null;
  idempotency_key: string;
  last_error: string | null;
  request_id: string;
  cost_usd: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};

export async function enqueueJob(input: EnqueueInput): Promise<JobRow> {
  const db = openDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  const stmt = db.$client.prepare(`
    INSERT INTO jobs (
      id, kind, input_json, status, attempts, max_attempts, priority,
      available_at, next_attempt_at, locked_at, locked_until, worker_id,
      idempotency_key, last_error, request_id, cost_usd, created_at,
      started_at, completed_at
    ) VALUES (
      @id, @kind, @input_json, 'pending', 0, @max_attempts, @priority,
      @available_at, NULL, NULL, NULL, NULL,
      @idempotency_key, NULL, @request_id, 0, @created_at, NULL, NULL
    ) ON CONFLICT(idempotency_key) DO NOTHING
  `);
  stmt.run({
    id,
    kind: input.kind,
    input_json: JSON.stringify(input.input),
    max_attempts: input.max_attempts ?? 3,
    priority: input.priority ?? 0,
    available_at: input.available_at ?? null,
    idempotency_key: input.idempotency_key,
    request_id: input.request_id,
    created_at: now,
  });
  const row = db.$client
    .prepare(`SELECT * FROM jobs WHERE idempotency_key = ?`)
    .get(input.idempotency_key) as JobRow;
  return row;
}

export type ClaimInput = { worker_id: string; lock_for_ms: number };

export async function claimNextJob(input: ClaimInput): Promise<JobRow | null> {
  const db = openDb();
  const sqlite = db.$client;
  const now = new Date();
  const nowIso = now.toISOString();
  const lockUntilIso = new Date(now.getTime() + input.lock_for_ms).toISOString();

  const tx = sqlite.transaction(() => {
    // BEGIN IMMEDIATE happens via better-sqlite3 transaction (acquires reserved lock).
    const candidate = sqlite
      .prepare(
        `SELECT id FROM jobs
          WHERE status = 'pending'
            AND (next_attempt_at IS NULL OR next_attempt_at <= @now)
            AND (available_at IS NULL OR available_at <= @now)
          ORDER BY priority DESC, id ASC
          LIMIT 1`,
      )
      .get({ now: nowIso }) as { id: string } | undefined;
    if (!candidate) return null;
    sqlite
      .prepare(
        `UPDATE jobs
            SET status = 'running',
                locked_at = @locked_at,
                locked_until = @locked_until,
                worker_id = @worker_id,
                attempts = attempts + 1,
                started_at = COALESCE(started_at, @locked_at)
          WHERE id = @id`,
      )
      .run({
        id: candidate.id,
        locked_at: nowIso,
        locked_until: lockUntilIso,
        worker_id: input.worker_id,
      });
    return candidate.id;
  });
  const id = tx.immediate();
  if (!id) return null;
  return sqlite.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id) as JobRow;
}

export async function recoverStaleJobs(): Promise<number> {
  const db = openDb();
  const now = new Date().toISOString();
  const r = db.$client
    .prepare(
      `UPDATE jobs
          SET status = 'pending',
              locked_at = NULL,
              locked_until = NULL,
              worker_id = NULL
        WHERE status = 'running' AND locked_until < @now`,
    )
    .run({ now });
  return r.changes;
}
```

- [ ] **Step 4: Re-export from `src/index.ts`**

```ts
export const VERSION = "0.0.0-plan1";
export * from "./client.js";
export * from "./jobs.js";
```

- [ ] **Step 5: Run tests, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/db
git commit -m "Add atomic job claim with INSERT OR IGNORE + crash recovery (Plan 1 Task 13)"
```

---

### Task 14: Audit log + ai_invocations + runtime_flags helpers + migrate script

**Files:**
- Create: `packages/db/src/audit.ts`
- Create: `packages/db/src/ai_invocations.ts`
- Create: `packages/db/src/runtime_flags.ts`
- Create: `packages/db/src/file_assets.ts`
- Create: `packages/db/test/helpers.test.ts`
- Create: `packages/db/scripts/migrate.ts`
- Create: `packages/db/scripts/seed-flags.ts`
- Modify: `packages/db/package.json` (`scripts.migrate`, `scripts.seed:flags`)
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/db/test/helpers.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";
import { writeAuditLog } from "../src/audit.js";
import { writeAiInvocation } from "../src/ai_invocations.js";
import { setFlag, getFlag } from "../src/runtime_flags.js";
import { recordFileAsset } from "../src/file_assets.js";

let path: string;
beforeEach(() => {
  path = join(tmpdir(), `wf-helpers-${Date.now()}-${Math.random()}.db`);
  migrate(openDb({ path }), { migrationsFolder: "./drizzle" });
});
afterEach(() => {
  closeDb();
  if (existsSync(path)) unlinkSync(path);
});

describe("writeAuditLog", () => {
  it("inserts and returns id", async () => {
    const r = await writeAuditLog({
      actor: "workflow",
      action: "test.action",
      target_kind: "job",
      target_id: "j1",
      payload: { ok: true },
      request_id: randomUUID(),
    });
    expect(r.id).toBeTruthy();
  });
});

describe("writeAiInvocation", () => {
  it("persists status + cost", async () => {
    const r = await writeAiInvocation({
      purpose: "resume.parse",
      provider: "fixture",
      model: "fixture-v1",
      tier: "cheap",
      prompt_version: "v1",
      input_hash: "abc",
      output: { ok: true },
      status: "ok",
      tokens_in: 100,
      tokens_out: 50,
      cost_usd: 0.001,
      latency_ms: 12,
      request_id: randomUUID(),
    });
    expect(r.id).toBeTruthy();
  });
});

describe("runtime_flags", () => {
  it("setFlag + getFlag round-trip", async () => {
    await setFlag("seed_warmed_at", "2026-05-27T00:00:00Z");
    expect(await getFlag("seed_warmed_at")).toBe("2026-05-27T00:00:00Z");
  });

  it("getFlag returns null if absent", async () => {
    expect(await getFlag("nonexistent")).toBeNull();
  });
});

describe("file_assets", () => {
  it("recordFileAsset returns id and is idempotent on sha256", async () => {
    const a = await recordFileAsset({
      kind: "resume_pdf",
      sha256: "0".repeat(64),
      storage_path: "./storage/foo.pdf",
      bytes_size: 100,
    });
    const b = await recordFileAsset({
      kind: "resume_pdf",
      sha256: "0".repeat(64),
      storage_path: "./storage/foo.pdf",
      bytes_size: 100,
    });
    expect(b.id).toBe(a.id);
  });
});
```

- [ ] **Step 2: Run, expect failures.**

- [ ] **Step 3: Implement helpers**

`packages/db/src/audit.ts`:

```ts
import { randomUUID } from "node:crypto";
import { openDb } from "./client.js";

export type AuditInput = {
  actor: "user" | "workflow" | "agent";
  action: string;
  target_kind: string;
  target_id: string;
  payload: unknown;
  request_id: string;
};

export async function writeAuditLog(i: AuditInput): Promise<{ id: string }> {
  const id = randomUUID();
  openDb().$client.prepare(`
    INSERT INTO audit_logs
      (id, actor, action, target_kind, target_id, payload_json, request_id, created_at)
    VALUES (@id, @actor, @action, @target_kind, @target_id, @payload, @request_id, @created_at)
  `).run({
    id,
    actor: i.actor,
    action: i.action,
    target_kind: i.target_kind,
    target_id: i.target_id,
    payload: JSON.stringify(i.payload),
    request_id: i.request_id,
    created_at: new Date().toISOString(),
  });
  return { id };
}
```

`packages/db/src/ai_invocations.ts`:

```ts
import { randomUUID } from "node:crypto";
import { openDb } from "./client.js";

export type AiInvocationInput = {
  job_id?: string | null;
  purpose: string;
  provider: string;
  model: string;
  tier: "cheap" | "strong";
  prompt_version: string;
  input_hash: string;
  output: unknown;
  status:
    | "ok"
    | "schema_invalid"
    | "api_failed"
    | "rate_limited"
    | "timeout"
    | "pii_leak_blocked";
  tokens_in?: number;
  tokens_out?: number;
  cost_usd?: number;
  latency_ms?: number;
  error?: string | null;
  error_field?: string | null;
  request_id: string;
};

export async function writeAiInvocation(i: AiInvocationInput): Promise<{ id: string }> {
  const id = randomUUID();
  openDb().$client.prepare(`
    INSERT INTO ai_invocations
      (id, job_id, purpose, provider, model, tier, prompt_version, input_hash,
       output_json, status, tokens_in, tokens_out, cost_usd, latency_ms,
       error, error_field, request_id, created_at)
    VALUES
      (@id, @job_id, @purpose, @provider, @model, @tier, @prompt_version, @input_hash,
       @output_json, @status, @tokens_in, @tokens_out, @cost_usd, @latency_ms,
       @error, @error_field, @request_id, @created_at)
  `).run({
    id,
    job_id: i.job_id ?? null,
    purpose: i.purpose,
    provider: i.provider,
    model: i.model,
    tier: i.tier,
    prompt_version: i.prompt_version,
    input_hash: i.input_hash,
    output_json: i.output == null ? null : JSON.stringify(i.output),
    status: i.status,
    tokens_in: i.tokens_in ?? 0,
    tokens_out: i.tokens_out ?? 0,
    cost_usd: i.cost_usd ?? 0,
    latency_ms: i.latency_ms ?? 0,
    error: i.error ?? null,
    error_field: i.error_field ?? null,
    request_id: i.request_id,
    created_at: new Date().toISOString(),
  });
  return { id };
}
```

`packages/db/src/runtime_flags.ts`:

```ts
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
```

`packages/db/src/file_assets.ts`:

```ts
import { randomUUID } from "node:crypto";
import { openDb } from "./client.js";

export type RecordFileAssetInput = {
  kind: "resume_pdf" | "generated_artifact";
  sha256: string;
  storage_path: string;
  bytes_size: number;
};

export async function recordFileAsset(
  i: RecordFileAssetInput,
): Promise<{ id: string }> {
  const db = openDb();
  const existing = db.$client
    .prepare(`SELECT id FROM file_assets WHERE sha256 = ?`)
    .get(i.sha256) as { id: string } | undefined;
  if (existing) return { id: existing.id };
  const id = randomUUID();
  db.$client.prepare(`
    INSERT INTO file_assets (id, kind, sha256, storage_path, bytes_size, created_at)
    VALUES (@id, @kind, @sha256, @storage_path, @bytes_size, @created_at)
  `).run({
    id,
    kind: i.kind,
    sha256: i.sha256,
    storage_path: i.storage_path,
    bytes_size: i.bytes_size,
    created_at: new Date().toISOString(),
  });
  return { id };
}
```

- [ ] **Step 4: Create migration runner script**

`packages/db/scripts/migrate.ts`:

```ts
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";

const db = openDb();
migrate(db, { migrationsFolder: "./drizzle" });
console.log("migrations applied");
closeDb();
```

`packages/db/scripts/seed-flags.ts`:

```ts
import { openDb, closeDb } from "../src/client.js";
import { setFlag, getFlag } from "../src/runtime_flags.js";

openDb();
const existing = await getFlag("rubric_version_in_use");
if (!existing) await setFlag("rubric_version_in_use", "v0.1.0");
console.log("flags seeded");
closeDb();
```

- [ ] **Step 5: Update `package.json` scripts**

```json
"migrate": "tsx scripts/migrate.ts",
"seed:flags": "tsx scripts/seed-flags.ts"
```

And add `"tsx": "4.19.1"` to devDependencies.

- [ ] **Step 6: Update `src/index.ts`**

```ts
export const VERSION = "0.0.0-plan1";
export * from "./client.js";
export * from "./jobs.js";
export * from "./audit.js";
export * from "./ai_invocations.js";
export * from "./runtime_flags.js";
export * from "./file_assets.js";
```

- [ ] **Step 7: Run tests + manual migrate**

```bash
pnpm install
pnpm --filter @worthyfit/db test
rm -rf storage && DATABASE_URL=file:./storage/worthyfit.db pnpm db:migrate
DATABASE_URL=file:./storage/worthyfit.db pnpm db:seed:flags
```

Expected: all tests pass; `storage/worthyfit.db` is created; flag seeded.

- [ ] **Step 8: Commit**

```bash
git add packages/db
git commit -m "Add audit + ai_invocations + runtime_flags + file_assets helpers and migrate/seed scripts (Plan 1 Task 14)"
```

---

## Phase 3 — packages/ai (Provider router + adapters + PII guard)

### Task 15: Provider adapter interface + fixture adapter

**Files:**
- Modify: `packages/ai/package.json` (deps)
- Create: `packages/ai/src/provider.ts`
- Create: `packages/ai/src/providers/fixture.ts`
- Create: `packages/ai/fixtures/.gitkeep`
- Create: `packages/ai/test/fixture_provider.test.ts`
- Modify: `packages/ai/src/index.ts`

- [ ] **Step 1: Update `packages/ai/package.json` dependencies**

```json
"dependencies": {
  "@worthyfit/shared": "workspace:*",
  "@worthyfit/db": "workspace:*",
  "zod": "3.23.8"
}
```

- [ ] **Step 2: Write the failing test**

`packages/ai/test/fixture_provider.test.ts`:

```ts
import { describe, it, expect, beforeAll } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FixtureProvider } from "../src/providers/fixture.js";

let dir: string;

beforeAll(() => {
  dir = join(tmpdir(), `wf-fix-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "resume.parse__abc123.json"),
    JSON.stringify({ output: { ok: true }, tokens_in: 10, tokens_out: 5 }),
  );
});

describe("FixtureProvider", () => {
  it("returns the canned output by purpose + input_hash", async () => {
    const p = new FixtureProvider({ rootDir: dir });
    const r = await p.invoke({
      purpose: "resume.parse",
      input_hash: "abc123",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "irrelevant",
    });
    expect(r.status).toBe("ok");
    expect(r.output).toEqual({ ok: true });
    expect(r.cost_usd).toBe(0);
  });

  it("returns api_failed when fixture is absent", async () => {
    const p = new FixtureProvider({ rootDir: dir });
    const r = await p.invoke({
      purpose: "resume.parse",
      input_hash: "missing",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("api_failed");
  });
});
```

- [ ] **Step 3: Run, expect failure.**

- [ ] **Step 4: Implement provider interface and fixture provider**

`packages/ai/src/provider.ts`:

```ts
import type { AiTier, ProviderName, AiInvocationStatus } from "@worthyfit/shared";

export type ProviderInvokeInput = {
  purpose: string;
  prompt_version: string;
  input_hash: string;
  tier: AiTier;
  prompt: string;
  /** Optional structured-output schema hint; providers that support it use it. */
  schema_hint?: unknown;
};

export type ProviderInvokeResult = {
  status: AiInvocationStatus;
  output: unknown;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  latency_ms: number;
  model: string;
  error?: string;
  error_field?: string;
};

export interface AiProvider {
  readonly name: ProviderName;
  invoke(input: ProviderInvokeInput): Promise<ProviderInvokeResult>;
}
```

`packages/ai/src/providers/fixture.ts`:

```ts
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { AiProvider, ProviderInvokeInput, ProviderInvokeResult } from "../provider.js";

export type FixtureProviderOptions = { rootDir: string };

export class FixtureProvider implements AiProvider {
  readonly name = "fixture" as const;
  constructor(private readonly opts: FixtureProviderOptions) {}

  async invoke(input: ProviderInvokeInput): Promise<ProviderInvokeResult> {
    const path = join(
      this.opts.rootDir,
      `${input.purpose}__${input.input_hash}.json`,
    );
    if (!existsSync(path)) {
      return {
        status: "api_failed",
        output: null,
        tokens_in: 0,
        tokens_out: 0,
        cost_usd: 0,
        latency_ms: 0,
        model: "fixture-v1",
        error: `fixture not found: ${path}`,
      };
    }
    const t0 = Date.now();
    const raw = JSON.parse(readFileSync(path, "utf-8")) as {
      output: unknown;
      tokens_in?: number;
      tokens_out?: number;
    };
    return {
      status: "ok",
      output: raw.output,
      tokens_in: raw.tokens_in ?? 0,
      tokens_out: raw.tokens_out ?? 0,
      cost_usd: 0,
      latency_ms: Date.now() - t0,
      model: "fixture-v1",
    };
  }
}
```

- [ ] **Step 5: Re-export from `src/index.ts`**

```ts
export const VERSION = "0.0.0-plan1";
export * from "./provider.js";
export { FixtureProvider } from "./providers/fixture.js";
```

Also create an empty `packages/ai/fixtures/.gitkeep` so the directory exists.

- [ ] **Step 6: Run, expect pass.**

- [ ] **Step 7: Commit**

```bash
git add packages/ai
git commit -m "Add AiProvider interface and FixtureProvider (Plan 1 Task 15)"
```

---

### Task 16: Claude provider adapter

**Files:**
- Modify: `packages/ai/package.json` (add `@anthropic-ai/sdk`)
- Create: `packages/ai/src/providers/claude.ts`
- Create: `packages/ai/test/claude_provider.test.ts`

- [ ] **Step 1: Add dependency**

In `packages/ai/package.json` dependencies:

```json
"@anthropic-ai/sdk": "0.30.1"
```

- [ ] **Step 2: Write the failing test (uses dependency injection — we do NOT call the real API in tests)**

`packages/ai/test/claude_provider.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { ClaudeProvider } from "../src/providers/claude.js";

describe("ClaudeProvider", () => {
  it("returns ok on a successful injected call", async () => {
    const fakeCreate = async () => ({
      id: "msg_x",
      model: "claude-sonnet-4-5",
      content: [{ type: "text", text: '{"ok":true}' } as const],
      usage: { input_tokens: 100, output_tokens: 20 },
    });
    const p = new ClaudeProvider({
      apiKey: "test",
      modelByTier: { cheap: "claude-haiku-4-5", strong: "claude-sonnet-4-5" },
      _createMessage: fakeCreate as never,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "strong",
      prompt_version: "v1",
      prompt: "Return JSON",
    });
    expect(r.status).toBe("ok");
    expect(r.output).toEqual({ ok: true });
    expect(r.tokens_in).toBe(100);
    expect(r.model).toBe("claude-sonnet-4-5");
  });

  it("returns rate_limited on 429", async () => {
    const fakeCreate = async () => {
      throw Object.assign(new Error("Too Many"), { status: 429 });
    };
    const p = new ClaudeProvider({
      apiKey: "test",
      modelByTier: { cheap: "claude-haiku-4-5", strong: "claude-sonnet-4-5" },
      _createMessage: fakeCreate as never,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "strong",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("rate_limited");
  });

  it("returns schema_invalid when output isn't JSON", async () => {
    const fakeCreate = async () => ({
      id: "msg_x",
      model: "claude-haiku-4-5",
      content: [{ type: "text", text: "not json here" } as const],
      usage: { input_tokens: 10, output_tokens: 5 },
    });
    const p = new ClaudeProvider({
      apiKey: "test",
      modelByTier: { cheap: "claude-haiku-4-5", strong: "claude-sonnet-4-5" },
      _createMessage: fakeCreate as never,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("schema_invalid");
  });
});
```

- [ ] **Step 3: Run, expect failure.**

- [ ] **Step 4: Implement**

`packages/ai/src/providers/claude.ts`:

```ts
import Anthropic from "@anthropic-ai/sdk";
import type { AiProvider, ProviderInvokeInput, ProviderInvokeResult } from "../provider.js";

type CreateFn = NonNullable<Anthropic["messages"]["create"]>;

export type ClaudeProviderOptions = {
  apiKey: string;
  modelByTier: { cheap: string; strong: string };
  /** Test seam: inject a fake `messages.create`. Real code passes Anthropic SDK's bound method. */
  _createMessage?: CreateFn;
};

// Approximate per-million-token USD pricing (update as Anthropic prices change).
const PRICING: Record<string, { in: number; out: number }> = {
  "claude-haiku-4-5": { in: 0.8, out: 4.0 },
  "claude-sonnet-4-5": { in: 3.0, out: 15.0 },
};

export class ClaudeProvider implements AiProvider {
  readonly name = "claude_sonnet" as const; // router can rename per binding
  private readonly create: CreateFn;
  constructor(private readonly opts: ClaudeProviderOptions) {
    if (opts._createMessage) {
      this.create = opts._createMessage;
    } else {
      const client = new Anthropic({ apiKey: opts.apiKey });
      this.create = client.messages.create.bind(client.messages);
    }
  }

  async invoke(input: ProviderInvokeInput): Promise<ProviderInvokeResult> {
    const model = this.opts.modelByTier[input.tier];
    const t0 = Date.now();
    let resp: Awaited<ReturnType<CreateFn>>;
    try {
      resp = await this.create({
        model,
        max_tokens: 4096,
        messages: [{ role: "user", content: input.prompt }],
      });
    } catch (err: unknown) {
      const status = (err as { status?: number }).status;
      const msg = (err as Error).message ?? "claude error";
      if (status === 429) {
        return errResult(model, "rate_limited", msg, t0);
      }
      if (status === 408 || /timeout/i.test(msg)) {
        return errResult(model, "timeout", msg, t0);
      }
      return errResult(model, "api_failed", msg, t0);
    }
    const text = resp.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("");
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        status: "schema_invalid",
        output: text,
        tokens_in: resp.usage.input_tokens,
        tokens_out: resp.usage.output_tokens,
        cost_usd: priceUsd(model, resp.usage.input_tokens, resp.usage.output_tokens),
        latency_ms: Date.now() - t0,
        model,
        error: "response was not valid JSON",
        error_field: undefined,
      };
    }
    return {
      status: "ok",
      output: parsed,
      tokens_in: resp.usage.input_tokens,
      tokens_out: resp.usage.output_tokens,
      cost_usd: priceUsd(model, resp.usage.input_tokens, resp.usage.output_tokens),
      latency_ms: Date.now() - t0,
      model,
    };
  }
}

function errResult(
  model: string,
  status: ProviderInvokeResult["status"],
  message: string,
  t0: number,
): ProviderInvokeResult {
  return {
    status,
    output: null,
    tokens_in: 0,
    tokens_out: 0,
    cost_usd: 0,
    latency_ms: Date.now() - t0,
    model,
    error: message,
  };
}

function priceUsd(model: string, tIn: number, tOut: number): number {
  const p = PRICING[model] ?? { in: 0, out: 0 };
  return (tIn * p.in + tOut * p.out) / 1_000_000;
}
```

- [ ] **Step 5: Run, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/ai
git commit -m "Add Claude provider adapter with injectable test seam (Plan 1 Task 16)"
```

---

### Task 17: GLM (Zhipu) provider adapter

**Files:**
- Create: `packages/ai/src/providers/glm.ts`
- Create: `packages/ai/test/glm_provider.test.ts`

GLM exposes an OpenAI-compatible REST endpoint at `https://open.bigmodel.cn/api/paas/v4/chat/completions`. We use plain `fetch` rather than pulling a vendor SDK to keep the dependency surface small.

- [ ] **Step 1: Write the failing test**

`packages/ai/test/glm_provider.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { GlmProvider } from "../src/providers/glm.js";

describe("GlmProvider", () => {
  it("returns ok on a successful injected fetch", async () => {
    const fakeFetch = async () =>
      new Response(
        JSON.stringify({
          model: "glm-4-flash",
          choices: [
            { message: { role: "assistant", content: '{"ok":true}' }, finish_reason: "stop" },
          ],
          usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    const p = new GlmProvider({
      apiKey: "test",
      modelByTier: { cheap: "glm-4-flash", strong: "glm-4-plus" },
      _fetch: fakeFetch,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("ok");
    expect(r.output).toEqual({ ok: true });
    expect(r.tokens_in).toBe(50);
    expect(r.model).toBe("glm-4-flash");
  });

  it("returns rate_limited on 429", async () => {
    const fakeFetch = async () => new Response("rate limited", { status: 429 });
    const p = new GlmProvider({
      apiKey: "test",
      modelByTier: { cheap: "glm-4-flash", strong: "glm-4-plus" },
      _fetch: fakeFetch,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("rate_limited");
  });

  it("returns schema_invalid for non-JSON content", async () => {
    const fakeFetch = async () =>
      new Response(
        JSON.stringify({
          model: "glm-4-flash",
          choices: [{ message: { role: "assistant", content: "not json" } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
        { status: 200 },
      );
    const p = new GlmProvider({
      apiKey: "test",
      modelByTier: { cheap: "glm-4-flash", strong: "glm-4-plus" },
      _fetch: fakeFetch,
    });
    const r = await p.invoke({
      purpose: "x",
      input_hash: "h",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "x",
    });
    expect(r.status).toBe("schema_invalid");
  });
});
```

- [ ] **Step 2: Run, expect failure.**

- [ ] **Step 3: Implement**

`packages/ai/src/providers/glm.ts`:

```ts
import type { AiProvider, ProviderInvokeInput, ProviderInvokeResult } from "../provider.js";

const GLM_ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/chat/completions";

const PRICING: Record<string, { in: number; out: number }> = {
  "glm-4-flash": { in: 0.0, out: 0.0 },     // currently free at the time of writing
  "glm-4-plus": { in: 0.5, out: 1.5 },      // approximate, in USD per 1M tokens
};

type GlmResponse = {
  model: string;
  choices: Array<{ message: { role: string; content: string }; finish_reason?: string }>;
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
};

export type GlmProviderOptions = {
  apiKey: string;
  modelByTier: { cheap: string; strong: string };
  _fetch?: typeof fetch;
  endpoint?: string;
};

export class GlmProvider implements AiProvider {
  readonly name = "glm_4_flash" as const;
  private readonly fetchFn: typeof fetch;
  private readonly endpoint: string;
  constructor(private readonly opts: GlmProviderOptions) {
    this.fetchFn = opts._fetch ?? fetch;
    this.endpoint = opts.endpoint ?? GLM_ENDPOINT;
  }

  async invoke(input: ProviderInvokeInput): Promise<ProviderInvokeResult> {
    const model = this.opts.modelByTier[input.tier];
    const t0 = Date.now();
    let resp: Response;
    try {
      resp = await this.fetchFn(this.endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.opts.apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: input.prompt }],
          response_format: { type: "json_object" },
          max_tokens: 4096,
        }),
      });
    } catch (e: unknown) {
      return errResult(model, "api_failed", (e as Error).message, t0);
    }
    if (resp.status === 429) return errResult(model, "rate_limited", "429", t0);
    if (resp.status === 408) return errResult(model, "timeout", "408", t0);
    if (!resp.ok) {
      const text = await resp.text();
      return errResult(model, "api_failed", `${resp.status} ${text}`, t0);
    }
    const json = (await resp.json()) as GlmResponse;
    const text = json.choices[0]?.message.content ?? "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        status: "schema_invalid",
        output: text,
        tokens_in: json.usage.prompt_tokens,
        tokens_out: json.usage.completion_tokens,
        cost_usd: priceUsd(model, json.usage.prompt_tokens, json.usage.completion_tokens),
        latency_ms: Date.now() - t0,
        model: json.model,
        error: "response was not valid JSON",
      };
    }
    return {
      status: "ok",
      output: parsed,
      tokens_in: json.usage.prompt_tokens,
      tokens_out: json.usage.completion_tokens,
      cost_usd: priceUsd(model, json.usage.prompt_tokens, json.usage.completion_tokens),
      latency_ms: Date.now() - t0,
      model: json.model,
    };
  }
}

function errResult(
  model: string,
  status: ProviderInvokeResult["status"],
  message: string,
  t0: number,
): ProviderInvokeResult {
  return {
    status,
    output: null,
    tokens_in: 0,
    tokens_out: 0,
    cost_usd: 0,
    latency_ms: Date.now() - t0,
    model,
    error: message,
  };
}

function priceUsd(model: string, tIn: number, tOut: number): number {
  const p = PRICING[model] ?? { in: 0, out: 0 };
  return (tIn * p.in + tOut * p.out) / 1_000_000;
}
```

- [ ] **Step 4: Run, expect pass.**

- [ ] **Step 5: Commit**

```bash
git add packages/ai
git commit -m "Add GLM (Zhipu) provider adapter via fetch with injectable seam (Plan 1 Task 17)"
```

---

### Task 18: Router with env-based tier→provider resolution + ai_invocations write + PII guard

**Files:**
- Create: `packages/ai/src/router.ts`
- Create: `packages/ai/src/pii_guard.ts`
- Create: `packages/ai/test/router.test.ts`
- Create: `packages/ai/test/pii_guard.test.ts`
- Modify: `packages/ai/src/index.ts`

- [ ] **Step 1: Write the failing PII-guard test**

`packages/ai/test/pii_guard.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { piiGuard } from "../src/pii_guard.js";

const ident = {
  full_name: "Alice",
  email: { value: "alice@example.com", sensitive: true },
  phone: { value: "+1 555 0100", sensitive: true },
  address: { value: "Pittsburgh, PA", sensitive: true },
  links: [],
};

describe("piiGuard", () => {
  it("rejects a prompt with raw email and returns the leaked field", () => {
    const r = piiGuard("Please email alice@example.com", ident, {
      bypass_for_resume_parse: false,
      purpose: "outreach.draft",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.field).toBe("email");
    }
  });

  it("rejects when phone leaks", () => {
    const r = piiGuard("Call +1 555 0100", ident, {
      bypass_for_resume_parse: false,
      purpose: "outreach.draft",
    });
    expect(r.ok).toBe(false);
  });

  it("permits a clean prompt", () => {
    expect(
      piiGuard("Tell me about the role", ident, {
        bypass_for_resume_parse: false,
        purpose: "thesis.draft",
      }).ok,
    ).toBe(true);
  });

  it("ONLY resume.parse may bypass the guard", () => {
    const promptWithEmail = "Resume text: Alice alice@example.com Pittsburgh PA";
    const allowed = piiGuard(promptWithEmail, ident, {
      bypass_for_resume_parse: true,
      purpose: "resume.parse",
    });
    expect(allowed.ok).toBe(true);

    const blocked = piiGuard(promptWithEmail, ident, {
      bypass_for_resume_parse: true,
      purpose: "outreach.draft",
    });
    expect(blocked.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run, expect failure.**

- [ ] **Step 3: Implement PII guard**

`packages/ai/src/pii_guard.ts`:

```ts
import { isSensitiveLeak, type ProfileIdentity } from "@worthyfit/shared";

export type PiiGuardOptions = {
  bypass_for_resume_parse: boolean;
  purpose: string;
};

export type PiiGuardResult =
  | { ok: true }
  | { ok: false; field: "email" | "phone" | "address" };

export function piiGuard(
  prompt: string,
  identity: ProfileIdentity,
  opts: PiiGuardOptions,
): PiiGuardResult {
  // Bypass is honored ONLY for purpose='resume.parse'. Any other purpose
  // setting bypass=true is ignored — this is enforced here, not by callers.
  const bypass = opts.bypass_for_resume_parse && opts.purpose === "resume.parse";
  if (bypass) return { ok: true };
  const leak = isSensitiveLeak(prompt, identity);
  if (leak.leaked) return { ok: false, field: leak.field };
  return { ok: true };
}
```

- [ ] **Step 4: Run pii_guard.test, expect pass.**

- [ ] **Step 5: Write the failing router test**

`packages/ai/test/router.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { Router } from "../src/router.js";
import { FixtureProvider } from "../src/providers/fixture.js";

let dbPath: string;
let fixDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-router-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-router-fix-${Date.now()}-${Math.random()}`);
  mkdirSync(fixDir, { recursive: true });
  process.env.DATABASE_URL = `file:${dbPath}`;
  migrate(openDb({ path: dbPath }), {
    migrationsFolder: "../db/drizzle",
  });
  writeFileSync(
    join(fixDir, "resume.parse__h1.json"),
    JSON.stringify({ output: { parsed: true }, tokens_in: 10, tokens_out: 4 }),
  );
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

const identity = {
  full_name: "Alice",
  email: { value: "alice@example.com", sensitive: true },
  phone: { value: "+1 555 0100", sensitive: true },
  address: { value: "Pittsburgh, PA", sensitive: true },
  links: [],
};

describe("Router", () => {
  it("routes cheap tier to fixture provider, writes ai_invocations row", async () => {
    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const reqId = randomUUID();
    const r = await router.invoke({
      purpose: "resume.parse",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "resume content",
      input_hash: "h1",
      request_id: reqId,
      bypass_for_resume_parse: true,
      identity,
    });
    expect(r.status).toBe("ok");
    const rows = openDb({ path: dbPath }).$client
      .prepare("SELECT * FROM ai_invocations WHERE request_id = ?")
      .all(reqId);
    expect(rows.length).toBe(1);
  });

  it("PII guard blocks downstream prompt with raw email; writes pii_leak_blocked row", async () => {
    const router = new Router({
      providers: { fixture: new FixtureProvider({ rootDir: fixDir }) },
      tierBinding: { cheap: "fixture", strong: "fixture" },
      mode: "fixture",
    });
    const reqId = randomUUID();
    await expect(
      router.invoke({
        purpose: "outreach.draft",
        tier: "cheap",
        prompt_version: "v1",
        prompt: "Email alice@example.com",
        input_hash: "x",
        request_id: reqId,
        bypass_for_resume_parse: false,
        identity,
      }),
    ).rejects.toThrowError(/pii_leak_blocked/);
    const row = openDb({ path: dbPath }).$client
      .prepare("SELECT status FROM ai_invocations WHERE request_id = ?")
      .get(reqId) as { status: string };
    expect(row.status).toBe("pii_leak_blocked");
  });
});
```

- [ ] **Step 6: Run, expect failure.**

- [ ] **Step 7: Implement router**

`packages/ai/src/router.ts`:

```ts
import { PiiLeakError, AiProviderError, SchemaValidationError } from "@worthyfit/shared";
import type {
  AiTier,
  ProviderName,
  WorthyfitLlmMode,
  ProfileIdentity,
} from "@worthyfit/shared";
import { writeAiInvocation } from "@worthyfit/db";
import type { AiProvider } from "./provider.js";
import { piiGuard } from "./pii_guard.js";

export type RouterOptions = {
  providers: Partial<Record<ProviderName, AiProvider>>;
  tierBinding: Record<AiTier, ProviderName>;
  mode: WorthyfitLlmMode;
};

export type RouterInvokeInput = {
  purpose: string;
  tier: AiTier;
  prompt_version: string;
  prompt: string;
  input_hash: string;
  request_id: string;
  job_id?: string | null;
  /** For downstream calls, identity is required so the PII guard can scan. */
  identity: ProfileIdentity;
  /** Only honored when purpose === 'resume.parse'. */
  bypass_for_resume_parse: boolean;
};

export type RouterInvokeResult = {
  output: unknown;
  cost_usd: number;
  tokens_in: number;
  tokens_out: number;
  model: string;
  provider: ProviderName;
};

export class Router {
  constructor(private readonly opts: RouterOptions) {}

  resolveProvider(tier: AiTier): { provider: AiProvider; name: ProviderName } {
    const desired = this.opts.tierBinding[tier];
    // In fixture mode, force fixture provider for both tiers if available.
    if (this.opts.mode === "fixture") {
      const fx = this.opts.providers["fixture"];
      if (!fx) {
        throw new AiProviderError(
          "api_failed",
          "fixture mode requested but fixture provider not configured",
        );
      }
      return { provider: fx, name: "fixture" };
    }
    // In hybrid mode, strong tier maps to fixture.
    if (this.opts.mode === "hybrid" && tier === "strong") {
      const fx = this.opts.providers["fixture"];
      if (!fx) {
        throw new AiProviderError(
          "api_failed",
          "hybrid mode requested but fixture provider not configured",
        );
      }
      return { provider: fx, name: "fixture" };
    }
    const p = this.opts.providers[desired];
    if (!p) {
      throw new AiProviderError("api_failed", `provider ${desired} not configured`);
    }
    return { provider: p, name: desired };
  }

  async invoke(input: RouterInvokeInput): Promise<RouterInvokeResult> {
    const guard = piiGuard(input.prompt, input.identity, {
      bypass_for_resume_parse: input.bypass_for_resume_parse,
      purpose: input.purpose,
    });
    if (!guard.ok) {
      await writeAiInvocation({
        job_id: input.job_id ?? null,
        purpose: input.purpose,
        provider: "guard",
        model: "none",
        tier: input.tier,
        prompt_version: input.prompt_version,
        input_hash: input.input_hash,
        output: null,
        status: "pii_leak_blocked",
        error: `leaked field: ${guard.field}`,
        error_field: guard.field,
        request_id: input.request_id,
      });
      throw new PiiLeakError(
        `pii_leak_blocked: ${guard.field} present in prompt for purpose '${input.purpose}'`,
        guard.field,
      );
    }

    const { provider, name } = this.resolveProvider(input.tier);
    const r = await provider.invoke({
      purpose: input.purpose,
      input_hash: input.input_hash,
      tier: input.tier,
      prompt_version: input.prompt_version,
      prompt: input.prompt,
    });
    await writeAiInvocation({
      job_id: input.job_id ?? null,
      purpose: input.purpose,
      provider: name,
      model: r.model,
      tier: input.tier,
      prompt_version: input.prompt_version,
      input_hash: input.input_hash,
      output: r.output,
      status: r.status,
      tokens_in: r.tokens_in,
      tokens_out: r.tokens_out,
      cost_usd: r.cost_usd,
      latency_ms: r.latency_ms,
      error: r.error ?? null,
      error_field: r.error_field ?? null,
      request_id: input.request_id,
    });
    if (r.status === "ok") {
      return {
        output: r.output,
        cost_usd: r.cost_usd,
        tokens_in: r.tokens_in,
        tokens_out: r.tokens_out,
        model: r.model,
        provider: name,
      };
    }
    if (r.status === "schema_invalid") {
      throw new SchemaValidationError(
        r.error ?? "schema invalid",
        r.error_field,
      );
    }
    throw new AiProviderError(
      r.status as "api_failed" | "rate_limited" | "timeout",
      r.error ?? r.status,
    );
  }
}
```

- [ ] **Step 8: Update `src/index.ts`**

```ts
export const VERSION = "0.0.0-plan1";
export * from "./provider.js";
export * from "./pii_guard.js";
export { FixtureProvider } from "./providers/fixture.js";
export { ClaudeProvider } from "./providers/claude.js";
export { GlmProvider } from "./providers/glm.js";
export { Router } from "./router.js";
```

- [ ] **Step 9: Run all ai tests, expect pass.**

```bash
pnpm --filter @worthyfit/ai test
```

- [ ] **Step 10: Commit**

```bash
git add packages/ai
git commit -m "Add AI router with PII guard, env tier binding, ai_invocations logging (Plan 1 Task 18)"
```

---

### Task 19: Router factory that reads env and assembles providers

**Files:**
- Create: `packages/ai/src/router_factory.ts`
- Create: `packages/ai/test/router_factory.test.ts`
- Modify: `packages/ai/src/index.ts`

- [ ] **Step 1: Write the failing test**

`packages/ai/test/router_factory.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "@worthyfit/db";
import { createRouterFromEnv } from "../src/router_factory.js";

let dbPath: string;
let fixDir: string;

beforeEach(() => {
  dbPath = join(tmpdir(), `wf-rf-${Date.now()}-${Math.random()}.db`);
  fixDir = join(tmpdir(), `wf-rf-fix-${Date.now()}-${Math.random()}`);
  mkdirSync(fixDir, { recursive: true });
  process.env.DATABASE_URL = `file:${dbPath}`;
  process.env.WORTHYFIT_LLM_MODE = "fixture";
  process.env.CHEAP_PROVIDER = "fixture";
  process.env.STRONG_PROVIDER = "fixture";
  process.env.WORTHYFIT_FIXTURE_DIR = fixDir;
  migrate(openDb({ path: dbPath }), { migrationsFolder: "../db/drizzle" });
  writeFileSync(
    join(fixDir, "x__h1.json"),
    JSON.stringify({ output: { ok: 1 }, tokens_in: 1, tokens_out: 1 }),
  );
});

afterEach(() => {
  closeDb();
  if (existsSync(dbPath)) unlinkSync(dbPath);
  rmSync(fixDir, { recursive: true, force: true });
});

describe("createRouterFromEnv", () => {
  it("builds a router that resolves fixture mode end-to-end", async () => {
    const router = createRouterFromEnv();
    const result = await router.invoke({
      purpose: "x",
      tier: "cheap",
      prompt_version: "v1",
      prompt: "hi",
      input_hash: "h1",
      request_id: randomUUID(),
      identity: {
        full_name: "A",
        email: { value: "a@b.c", sensitive: true },
        phone: { value: "0", sensitive: true },
        address: { value: "X", sensitive: true },
        links: [],
      },
      bypass_for_resume_parse: false,
    });
    expect(result.output).toEqual({ ok: 1 });
    expect(result.provider).toBe("fixture");
  });
});
```

- [ ] **Step 2: Run, expect failure.**

- [ ] **Step 3: Implement**

`packages/ai/src/router_factory.ts`:

```ts
import { WorthyfitError } from "@worthyfit/shared";
import type { AiTier, ProviderName, WorthyfitLlmMode } from "@worthyfit/shared";
import { Router } from "./router.js";
import { FixtureProvider } from "./providers/fixture.js";
import { ClaudeProvider } from "./providers/claude.js";
import { GlmProvider } from "./providers/glm.js";
import type { AiProvider } from "./provider.js";

function readEnum<T extends string>(envKey: string, allowed: readonly T[], fallback: T): T {
  const v = process.env[envKey];
  if (v == null || v === "") return fallback;
  if ((allowed as readonly string[]).includes(v)) return v as T;
  throw new WorthyfitError("generic_failure", `${envKey} has invalid value: ${v}`);
}

export function createRouterFromEnv(): Router {
  const mode = readEnum<WorthyfitLlmMode>(
    "WORTHYFIT_LLM_MODE",
    ["live", "hybrid", "fixture"] as const,
    "live",
  );
  const cheap = readEnum<ProviderName>(
    "CHEAP_PROVIDER",
    [
      "glm_4_flash",
      "glm_4_plus",
      "claude_haiku",
      "claude_sonnet",
      "openai_4o_mini",
      "openai_4o",
      "fixture",
    ] as const,
    "glm_4_flash",
  );
  const strong = readEnum<ProviderName>(
    "STRONG_PROVIDER",
    [
      "glm_4_flash",
      "glm_4_plus",
      "claude_haiku",
      "claude_sonnet",
      "openai_4o_mini",
      "openai_4o",
      "fixture",
    ] as const,
    "claude_sonnet",
  );

  const providers: Partial<Record<ProviderName, AiProvider>> = {};
  const needFixture = mode === "fixture" || mode === "hybrid";
  const wantClaude = mode !== "fixture" && (cheap.startsWith("claude") || strong.startsWith("claude"));
  const wantGlm = mode !== "fixture" && (cheap.startsWith("glm") || (mode === "live" && strong.startsWith("glm")));

  if (needFixture) {
    const dir = process.env.WORTHYFIT_FIXTURE_DIR ?? "./packages/ai/fixtures";
    providers["fixture"] = new FixtureProvider({ rootDir: dir });
  }
  if (wantClaude) {
    const k = process.env.ANTHROPIC_API_KEY;
    if (!k) throw new WorthyfitError("generic_failure", "ANTHROPIC_API_KEY required");
    providers["claude_sonnet"] = new ClaudeProvider({
      apiKey: k,
      modelByTier: { cheap: "claude-haiku-4-5", strong: "claude-sonnet-4-5" },
    });
    providers["claude_haiku"] = providers["claude_sonnet"];
  }
  if (wantGlm) {
    const k = process.env.ZHIPU_API_KEY;
    if (!k) throw new WorthyfitError("generic_failure", "ZHIPU_API_KEY required");
    const glm = new GlmProvider({
      apiKey: k,
      modelByTier: { cheap: "glm-4-flash", strong: "glm-4-plus" },
    });
    providers["glm_4_flash"] = glm;
    providers["glm_4_plus"] = glm;
  }

  return new Router({
    providers,
    tierBinding: { cheap, strong } satisfies Record<AiTier, ProviderName>,
    mode,
  });
}
```

- [ ] **Step 4: Re-export.** Append to `src/index.ts`: `export { createRouterFromEnv } from "./router_factory.js";`

- [ ] **Step 5: Run all ai tests, expect pass.**

- [ ] **Step 6: Commit**

```bash
git add packages/ai
git commit -m "Add createRouterFromEnv factory honoring spec §3.3 env matrix (Plan 1 Task 19)"
```

---

## Phase 4 — Plan 1 verification checkpoint

### Task 20: Repo-wide verification + Plan 1 close-out

**Files:** none new — only verification

- [ ] **Step 1: Clean install + typecheck + test from scratch**

```bash
rm -rf node_modules packages/*/node_modules apps/*/node_modules
rm -rf storage
pnpm install
pnpm typecheck
pnpm test
```

Expected:
- `pnpm install` completes without errors.
- `pnpm typecheck` reports zero TS errors across all packages.
- `pnpm test` reports green for `@worthyfit/shared`, `@worthyfit/db`, `@worthyfit/ai`, `@worthyfit/scoring` (sanity only), `@worthyfit/workflows` (sanity only).

- [ ] **Step 2: Manual smoke**

```bash
rm -rf storage
DATABASE_URL=file:./storage/worthyfit.db pnpm db:migrate
DATABASE_URL=file:./storage/worthyfit.db pnpm db:seed:flags
pnpm dev
# In another shell:
curl -s http://localhost:3000 | grep "Plan 1 complete"
```

Expected: `<p data-testid="placeholder">v0 scaffold — Plan 1 complete</p>` found.

- [ ] **Step 3: Confirm spec §11.3 invariant — `outreach_messages` enum lacks `'sent'`**

```bash
sqlite3 storage/worthyfit.db "SELECT sql FROM sqlite_master WHERE name='outreach_messages'" | grep -v "'sent'" || echo "OK: 'sent' absent"
```

Expected: prints `OK: 'sent' absent`.

- [ ] **Step 4: Tag Plan 1 completion**

```bash
git tag plan-1-complete -m "v0 Plan 1 (foundation) complete: scaffold + shared + db + ai router"
```

- [ ] **Step 5: Commit (anything outstanding)**

If `pnpm install` updated lockfiles or any docs changed, stage and commit. Otherwise:

```bash
git status
# If clean: nothing to do.
```

---

## Plan 1 Summary

After Plan 1:

| Outcome | Verification |
|---|---|
| pnpm monorepo with five packages + apps/web | `pnpm install` clean |
| `@worthyfit/shared` ships all v0 schemas, enums, errors, profile + Xinrong + Huawei + outreach + opportunity-score + thesis | `pnpm --filter @worthyfit/shared test` green |
| `@worthyfit/db` schema covers all v0 tables (incl. `pipeline_events`, `runtime_flags`), atomic job claim, helpers | `pnpm --filter @worthyfit/db test` green; `db:migrate` works |
| `@worthyfit/ai` ships Fixture, Claude, GLM adapters + Router with mandatory PII guard + env factory | `pnpm --filter @worthyfit/ai test` green; PII leak test demonstrates fail-closed |
| `outreach_messages.status` enum on disk excludes `'sent'` | Manual SQLite check in Task 20 step 3 |
| `apps/web` shows placeholder page | `pnpm dev` + curl check |

**What Plan 1 does NOT include (intentionally):**
- No workflow runner (Plan 2)
- No scoring functions (Plan 2)
- No PDF parsing (Plan 2)
- No UI beyond placeholder (Plan 3)
- No seed corpus / fixtures (Plan 4)
- No safety tests beyond the unit-level PII guard (Plan 4)

**Hand-off to Plan 2:** with the foundation in place, Plan 2 will add `packages/workflows` (runner, `runStepInline`, idempotency keys), `packages/scoring` (rubric pure functions + effort router + Xinrong sum gate), and all 8 v0 workflow steps including `seed.warmup` and `feed.generate`.
