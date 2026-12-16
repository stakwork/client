import { z, defineStep } from "strut";
import { kindsOf } from "./_practice.js";
import { adminOnly, workflowThere } from "./_page.js";

/** strut's own workflow that plays an app's journeys ("run the tests"). */
export const TESTS_WORKFLOW = "journeys";

/**
 * The page's Run, on a work page's tests: strut's `journeys` workflow plays
 * that page's journeys on a throwaway copy of this box, with practice
 * underneath, and records each play as evidence about the version live here
 * (the page reads them with strut's own `app/claims`). It plays the apps'
 * real AI, as "run the tests" does. The page follows the run with
 * `test-run`.
 *
 * A step of this package starts it, so the page grants no workflow of
 * strut's: a box without one (a journey's own copy) still installs it.
 */
export default defineStep({
  type: "stakwork/client/run-tests",
  effect: "write",
  description:
    "Plays a work page's tests (its journeys) on a throwaway copy of this box: { app }, a page here that declares work. Starts strut's journeys workflow and answers { runId }; follow it with test-run. For this box's admins.",
  input: z.object({ app: z.string().min(1) }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "run-tests");
    if (!(await kindsOf(ctx, cfg.app)).length) throw new Error(`not_a_work_page: ${cfg.app} declares no work here`);
    const runs = ctx?.services?.runs;
    if (!runs?.launch) throw new Error("no_runs: this server starts no runs from a step");
    if ((await workflowThere(ctx, TESTS_WORKFLOW)) === false) throw new Error("no_tests: this box plays no tests (strut's journeys workflow is not here)");
    const { runId } = await runs.launch({ workflow: TESTS_WORKFLOW, input: { apps: [cfg.app] } });
    return { runId };
  },
});
