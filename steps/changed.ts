import { z, defineStep } from "strut";
import { catchUp } from "./_catch-up.js";
import { ACCOUNT } from "./_link.js";

/**
 * Stakwork's box tells this one that one of its tasks changed: an answer
 * handed in, accepted, or a task ended (customers.md, "Telling their box").
 * The call says nothing else: this box reads Stakwork's `changed` itself
 * and acts on it (steps/_catch-up.ts), so a call that says the wrong thing
 * changes nothing. It answers Stakwork's account on this box alone.
 */
export default defineStep({
  type: "stakwork/client/changed",
  effect: "write",
  description: "Stakwork's box says a task changed: this box reads what changed there and acts on it. Only Stakwork's account calls it.",
  input: z.object({}).passthrough(),
  output: z.any(),
  async run(_cfg, ctx) {
    if (ctx.actor !== ACCOUNT) throw new Error(`not_stakwork: only Stakwork's account (${ACCOUNT}) tells this box of a change`);
    return catchUp(ctx);
  },
});
