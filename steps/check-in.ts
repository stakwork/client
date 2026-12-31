import { z, defineStep } from "strut";
import { catchUp } from "./_catch-up.js";
import { renewIfDue } from "./_connect.js";

/**
 * Every minute (strut.yaml, `schedules`): what Stakwork's box changed since
 * the last look. Stakwork's box tells this one at once, so this only
 * catches what a missed call left behind: this box was down, or the link.
 * A link that is down is recorded for the page, not a failed run. It also
 * renews a link Connect made, halfway through its year (steps/_connect.ts).
 */
export default defineStep({
  type: "stakwork/client/check-in",
  effect: "write",
  description: "Reads what changed on Stakwork's box since the last look, and acts on it.",
  input: z.object({}).passthrough(),
  output: z.any(),
  async run(_cfg, ctx) {
    const out = await catchUp(ctx);
    if (out.ok) await renewIfDue(ctx);
    return out;
  },
});
