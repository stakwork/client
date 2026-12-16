import { z, defineStep } from "strut";
import { practising } from "./_practice.js";

/** Work to pick from a list: none on this box. Stakwork's workers pick on
 *  Stakwork's box (steps/_practice.ts). */
export default defineStep({
  type: "stakwork/client/list",
  effect: "read",
  worker: true,
  description: "Work to pick from a list, as Stakwork's `list` answers: { tasks }. Always empty here: Stakwork's workers pick on Stakwork's box.",
  input: z.object({ type: z.string().optional() }),
  output: z.any(),
  async run(_cfg, ctx) {
    await practising(ctx);
    return { tasks: [] };
  },
});
