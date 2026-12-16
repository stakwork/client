import { z, defineStep } from "strut";
import { fileOf } from "./_practice.js";

/** One file of a try, for the page (steps/_practice.ts). */
export default defineStep({
  type: "stakwork/client/file",
  effect: "read",
  worker: true,
  description: "One file of a try of the person's: { lease, path }. Answers { path, mediaType, bytes, base64 | text }. One of this box's admins alone.",
  input: z.object({ lease: z.string().min(1), path: z.string().min(1), link: z.boolean().optional(), all: z.boolean().optional(), small: z.boolean().optional() }),
  output: z.any(),
  async run(cfg, ctx) {
    return fileOf(ctx, cfg.lease, cfg.path);
  },
});
