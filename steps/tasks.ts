import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";
import { triesAsTasks } from "./_practice.js";
import { runOf } from "./_work.js";

/**
 * The page's Tasks: this customer's tasks on Stakwork's box, newest first, a
 * page at a time, each with where it stands and the run here it belongs to;
 * and, among them, this box's admins' tries of its work pages, which never
 * reach Stakwork (`practice: true`, by Practice).
 */
export default defineStep({
  type: "stakwork/client/tasks",
  effect: "read",
  description:
    "This customer's tasks on Stakwork's box, newest first: { tasks: [{ id, skill, state, created, settledAt?, answer?, by?, why?, leases, …, run?: { workflow, runId } }] }. " +
    "`state`: open (waiting for a worker), working (in a worker's hands), checking (waits for this box's OK), returned (sent back), accepted, ended (with `why`); workers by label. `run`: the run here it belongs to. Tries of a work page here are among them, `practice: true`. `skill`, `before` (the last one's `created`) and `limit` page through. For this box's admins.",
  input: z.object({ skill: z.string().min(1).optional(), before: z.number().optional(), limit: z.number().int().min(1).max(200).optional() }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "tasks");
    const limit = cfg.limit ?? 50;
    const [out, tries] = await Promise.all([stakwork(ctx, STAKWORK.tasks, { ...cfg, limit }), triesAsTasks(ctx, { ...cfg, limit })]);
    const theirs: Array<Record<string, unknown>> = Array.isArray(out?.tasks) ? out.tasks : [];
    for (const t of theirs) {
      const run = await runOf(ctx, String(t.id));
      if (run) t.run = run;
    }
    // Each list is its newest before `before`, so the newest of both is this page.
    const tasks = [...theirs, ...tries].sort((a, b) => Number(b.created) - Number(a.created)).slice(0, limit);
    return { tasks };
  },
});
