import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";
import { asTask, tryOf } from "./_practice.js";
import { checksOf, runOf } from "./_work.js";

/** The page opens one task: as Stakwork's box has it, what this box's
 *  checks said of its answers, and the run here it belongs to. A try of a
 *  work page here is read here, as the list shows it. */
export default defineStep({
  type: "stakwork/client/task",
  effect: "read",
  description:
    "One of this customer's tasks on Stakwork's box, { id }: { task, checks: [{ status, ok?, why?, by?, workflow?, runId?, at }], run?: { workflow, runId } }, `task` as Stakwork's box reads it (its turns, answers, files and what was said), `checks` what this box's checks said, `run` the run here it belongs to. For this box's admins.",
  input: z.object({ id: z.string().min(1) }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "task");
    const tried = await tryOf(ctx, cfg.id);
    if (tried) {
      const task = asTask(tried);
      return { task, checks: await checksOf(ctx, cfg.id), ...(task.run ? { run: task.run } : {}) };
    }
    const { task } = await stakwork(ctx, STAKWORK.task, { id: cfg.id });
    const [checks, run] = await Promise.all([checksOf(ctx, cfg.id), runOf(ctx, cfg.id)]);
    return { task, checks, ...(run ? { run } : {}) };
  },
});
