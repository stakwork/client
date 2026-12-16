import { z, defineStep } from "strut";
import { adminOnly } from "./_page.js";
import { TESTS_WORKFLOW } from "./run-tests.js";

/** How a run of a work page's tests (run-tests) stands: running, or how it
 *  ended, with what it counted. */
export default defineStep({
  type: "stakwork/client/test-run",
  effect: "read",
  description:
    "How a run of a work page's tests stands: { runId } from run-tests. Answers { status, passed?, failed?, notPlayed?, error? }. For this box's admins.",
  input: z.object({ runId: z.string().min(1) }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "test-run");
    const runs = ctx?.services?.runs;
    if (!runs?.get) throw new Error("no_runs: this server reads no runs from a step");
    const run = (await runs.get({ workflow: TESTS_WORKFLOW, runId: cfg.runId })) as { status?: string; output?: Record<string, any>; error?: { message?: string } } | null;
    if (!run) throw new Error(`no_run: there is no run ${cfg.runId} of the tests`);
    const out = (run.output?.verify ?? run.output) as { passed?: number; failed?: number; notPlayed?: number } | undefined;
    return {
      status: String(run.status),
      ...(typeof out?.passed === "number" ? { passed: out.passed, failed: out.failed ?? 0, notPlayed: out.notPlayed ?? 0 } : {}),
      ...(run.error?.message ? { error: run.error.message } : {}),
    };
  },
});
