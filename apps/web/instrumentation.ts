// Next.js calls register() once per Node-runtime process boot.
// We use it to recover stale workflow locks and start the runner tick loop
// (spec §3.1: "v0 deployment: single long-lived Node process").
export async function register(): Promise<void> {
  // Defensive: only in Node runtime (not Edge).
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getRunner } = await import("./src/lib/runner.js");
  const runner = getRunner();
  await runner.recoverOnStartup();
  runner.start(2000);
}
