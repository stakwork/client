import { z, defineStep } from "strut";
import { ASK, byName } from "./_graph.js";
import { HANDING_MS, startPending } from "./_asks.js";

/**
 * Strut asks whether an ask a run waits on needs that run again: right
 * after the run parks, and for every waiting run when the server starts.
 * Yes wakes the run, whose `human` step asks again (steps/ask.ts).
 *
 * Answered or ended: yes. Open at Stakwork: no, however long it takes.
 * A hand-out that never finished: yes once it is a minute old, so the ask
 * tries again. An ask not recorded yet (a run started for a worker's
 * answer, steps/_catch-up.ts): yes once no start is pending, so a run that
 * waited for nothing asks again.
 */
export default defineStep({
  type: "stakwork/client/settled",
  effect: "read",
  description: "Whether the run waiting on a task handed to Stakwork should look again: it was answered or ended, or its hand-out should be tried again.",
  input: z.object({ id: z.string() }),
  output: z.object({ settled: z.boolean() }),
  async run(cfg, ctx) {
    const ask = await byName(ctx, ASK, cfg.id);
    if (!ask) return { settled: !(await startPending(ctx)) };
    const p = ask.properties;
    if (p.status === "accepted" || p.status === "ended") return { settled: true };
    if (p.status === "handing") return { settled: Date.now() - Number(p.made_at) >= HANDING_MS };
    return { settled: false };
  },
});
