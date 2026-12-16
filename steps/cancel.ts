import { z, defineStep } from "strut";
import { ASK, byName, edit } from "./_graph.js";
import { cancelAt } from "./_cancel.js";
import { cancelTry } from "./_practice.js";

/** Strut tells of a cancel: the run that waited on an ask was cancelled, so
 *  nobody should answer it. Its task is cancelled on Stakwork's box. */
export default defineStep({
  type: "stakwork/client/cancel",
  effect: "write",
  description: "Cancels on Stakwork's box the task a cancelled run waited on.",
  input: z.object({ id: z.string(), workflow: z.string(), runId: z.string() }),
  output: z.any(),
  async run(cfg, ctx) {
    const ask = await byName(ctx, ASK, cfg.id);
    if (!ask || !["handing", "open"].includes(ask.properties.status)) return { cancelled: false };
    // Never handed out: nothing at Stakwork to cancel.
    if (!ask.properties.task) {
      await edit(ctx, ask.ref_id, { status: "ended", why: "task_cancelled: the run that asked was cancelled", settled_at: Date.now() });
      return { cancelled: true };
    }
    // A try on a journey's copy (steps/_practice.ts): nothing at Stakwork.
    if (await cancelTry(ctx, ask)) return { cancelled: true };
    return { cancelled: await cancelAt(ctx, ask) };
  },
});
