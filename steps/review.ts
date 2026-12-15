import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";

/** The page decides an answer that waits for this box's OK: Accept, or Send
 *  back with a reason, which the worker reads. */
export default defineStep({
  type: "stakwork/client/review",
  effect: "write",
  description:
    "Decides an answer to this customer's task that waits for their OK, on Stakwork's box: { task, skill, worker?, verdict: ok | rejected, why? }, `skill` the task's `checking`, `worker` its label when several answers wait, `why` (with rejected) what the worker reads. Answers { task, worker, verdict: accepted | checked | returned }. For this box's admins.",
  input: z.object({
    task: z.string().min(1),
    skill: z.string().min(1),
    worker: z.string().min(1).optional(),
    verdict: z.enum(["ok", "rejected"]),
    why: z.string().trim().max(2000).optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "review");
    if (cfg.verdict === "rejected" && !cfg.why) throw new Error("bad_request: why is what the worker reads when it comes back to them");
    return stakwork(ctx, STAKWORK.review, cfg);
  },
});
