import { z, defineStep } from "strut";
import { skip } from "./_practice.js";

/** Let a try go (steps/_practice.ts): it is deleted, with its files. */
export default defineStep({
  type: "stakwork/client/skip",
  effect: "write",
  worker: true,
  description: "Lets a try go, deleted with its files: { lease? } (left out: the one in hand). One of this box's admins alone.",
  input: z.object({ lease: z.string().optional(), reason: z.string().optional(), all: z.boolean().optional() }),
  output: z.any(),
  async run(cfg, ctx) {
    return skip(ctx, cfg);
  },
});
