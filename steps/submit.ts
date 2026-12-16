import { z, defineStep } from "strut";
import { submit } from "./_practice.js";

/** Hand a try in (steps/_practice.ts): held to the declared answer and file
 *  rule, then this box's check runs on it, or it is accepted now. */
export default defineStep({
  type: "stakwork/client/submit",
  effect: "write",
  worker: true,
  description:
    "Hands a try in, as Stakwork's `submit` takes it: { lease?, answer?, attachments? }. The answer must fit the declared shape and its files the declared rule. The kind of work's check here runs on it ({ judging: true }), or it is accepted now; accepted, the workflow its work starts runs with it, by Practice. One of this box's admins alone; nothing reaches Stakwork.",
  input: z.object({
    lease: z.string().optional(),
    answer: z.unknown().optional().describe("the answer; on work saved as it goes, left out: the answer saved so far"),
    attachments: z.unknown().optional().describe("the files: [{ name, mediaType?, data | upload }]"),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    return submit(ctx, cfg);
  },
});
