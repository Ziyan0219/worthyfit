import { resolve } from "node:path";
import { createRouterFromEnv } from "@worthyfit/ai";
import {
  StepRegistry, WorkflowRunner,
  resumeParseStep, resumeNormalizeStep,
  roleSeedImportStep, roleParseStep,
  companyEnrichStrongStep, founderEnrichStrongStep,
  seedWarmupStep, opportunityScoreStep, feedGenerateStep,
  pipelineEventLogStep, thesisDraftStep, connectionSuggestStep, outreachDraftStep,
} from "@worthyfit/workflows";

// Module-level singletons. Next.js dev HMR may re-import this file, so we
// guard against creating a second runner — there can only be one tick loop
// per process (spec §3.1).
let _runner: WorkflowRunner | null = null;
let _registry: StepRegistry | null = null;
let _runnerRecovered = false;

function buildRegistry(): StepRegistry {
  const router = createRouterFromEnv();
  const registry = new StepRegistry();
  const seedDir = resolve(process.cwd(), "../../seed");
  registry.register(resumeParseStep({ router }));
  registry.register(resumeNormalizeStep());
  registry.register(roleSeedImportStep({ seedDir }));
  registry.register(roleParseStep({ router }));
  registry.register(companyEnrichStrongStep({ router }));
  registry.register(founderEnrichStrongStep({ router }));
  registry.register(seedWarmupStep({ registry }));
  registry.register(opportunityScoreStep({ router }));
  registry.register(feedGenerateStep({ registry }));
  registry.register(pipelineEventLogStep());
  registry.register(thesisDraftStep({ router }));
  registry.register(connectionSuggestStep());
  registry.register(outreachDraftStep({ router }));
  return registry;
}

export type RunnerWithRegistry = WorkflowRunner & { registry: StepRegistry };

export function getRunner(): RunnerWithRegistry {
  if (_runner && _registry) {
    return Object.assign(_runner, { registry: _registry });
  }
  _registry = buildRegistry();
  _runner = new WorkflowRunner({
    registry: _registry,
    worker_id: `web-${process.pid}`,
    lock_for_ms: 60_000,
  });
  return Object.assign(_runner, { registry: _registry });
}

export async function ensureRunnerStarted(tickMs = 2000): Promise<RunnerWithRegistry> {
  const runner = getRunner();
  if (!_runnerRecovered) {
    await runner.recoverOnStartup();
    _runnerRecovered = true;
  }
  runner.start(tickMs);
  void runner.runOnce().catch(() => {});
  return runner;
}
