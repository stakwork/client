import { z, defineStep } from "strut";
import { CHECK, byName, edit } from "./_graph.js";
import { CHECK_WORKFLOW } from "./_asks.js";
import { sendVerdict } from "./_catch-up.js";
import { whyOf } from "./_link.js";
import { practiceUnchecked } from "./_practice.js";

/** What a check says when it sends an answer back without a reason. */
const SENT_BACK = "The check sent it back.";

/**
 * The last step of stakwork/client/check: what the skill's check said,
 * `{ ok, why? }`, goes to Stakwork's `review`. OK pays the worker and
 * accepts the answer; not OK sends it back to them with why. A check that
 * could not say (it failed, or said neither) sends nothing: the answer
 * waits for someone to mark it on Stakwork's page. A try of this box's own
 * work (steps/_practice.ts) is answered here instead: nothing goes to
 * Stakwork.
 */
export default defineStep({
  type: "stakwork/client/said",
  effect: "write",
  description: "Sends what a skill's check said of an answer to Stakwork's box: { check, said: { ok, why? } }. Only this package's own check workflow calls it.",
  input: z.object({ check: z.string().min(1), said: z.unknown().optional() }),
  output: z.any(),
  async run(cfg, ctx) {
    if (ctx?.workflow !== CHECK_WORKFLOW) throw new Error("checking_refused: an answer is checked by its skill's check alone");
    const check = await byName(ctx, CHECK, cfg.check);
    if (!check || check.properties.run_id !== ctx.runId || check.properties.status !== "checking") throw new Error("checking_refused: this run is not checking that answer");
    const said = (cfg.said ?? {}) as { ok?: unknown; why?: unknown; error?: unknown };
    if (typeof said.ok !== "boolean") {
      const why = typeof said.error === "string" && said.error ? `the check failed: ${said.error}` : "the check said neither OK nor not ({ ok, why? })";
      await edit(ctx, check.ref_id, { status: "failed", why });
      // A try of this box's own work goes back to the person, so they see it.
      await practiceUnchecked(ctx, check, why);
      return { verdict: null, why };
    }
    const why = typeof said.why === "string" && said.why.trim() ? said.why.trim().slice(0, 2000) : said.ok ? undefined : SENT_BACK;
    await edit(ctx, check.ref_id, { status: "sending", ok: said.ok, ...(why ? { why } : {}) });
    try {
      await sendVerdict(ctx, (await byName(ctx, CHECK, cfg.check))!);
    } catch (err) {
      // Kept as `sending`: the check-in sends it again.
      return { verdict: said.ok ? "ok" : "rejected", ...(why ? { why } : {}), sent: false, error: whyOf(err) };
    }
    return { verdict: said.ok ? "ok" : "rejected", ...(why ? { why } : {}), sent: true };
  },
});
