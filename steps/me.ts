import { z, defineStep } from "strut";
import { me } from "./_practice.js";

/** The person as a worker on this box: the page's kinds of work to try,
 *  unpaid (steps/_practice.ts). No balance, no withdraw. */
export default defineStep({
  type: "stakwork/client/me",
  effect: "read",
  worker: true,
  description: "The person as a worker here, as Stakwork's `me` answers: { actor, status, types, balance }. An admin may try this page's kinds of work, unpaid; anyone else is `new`, with nothing to try.",
  input: z.object({ invite: z.string().optional(), all: z.boolean().optional() }),
  output: z.any(),
  async run(_cfg, ctx) {
    return me(ctx);
  },
});
