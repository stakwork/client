import { z, defineStep } from "strut";
import { history } from "./_practice.js";

/** The person's tries, as a work page lists what a worker did (steps/_practice.ts). */
export default defineStep({
  type: "stakwork/client/history",
  effect: "read",
  worker: true,
  description:
    "The person's tries here, newest first, as Stakwork's `history` lists a worker's tasks: { kept?, lease?, all? }. `kept`: work saved as it goes; `lease`: that one, with every file. A try sent back has its review (`rejected`, why). One of this box's admins alone.",
  input: z.object({ lease: z.string().optional(), kept: z.boolean().optional(), all: z.boolean().optional(), group: z.string().optional(), groups: z.boolean().optional() }),
  output: z.any(),
  async run(cfg, ctx) {
    return history(ctx, cfg);
  },
});
