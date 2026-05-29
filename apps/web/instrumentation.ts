// Next.js calls register() once per Node-runtime process boot.
// We use it to recover stale workflow locks and start the runner tick loop
// (spec §3.1: "v0 deployment: single long-lived Node process").
export function shouldStartWorkflowRunner(runtime = process.env.NEXT_RUNTIME): boolean {
  return runtime !== "edge";
}

export async function register(): Promise<void> {
  // Defensive: skip Edge, but allow undefined in local Next dev.
  if (!shouldStartWorkflowRunner()) return;
  const { ensureRunnerStarted } = await import("./src/lib/runner.js");
  await ensureRunnerStarted(2000);
}
