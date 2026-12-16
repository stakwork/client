import { z, defineStep } from "strut";
import { save } from "./_practice.js";

/** A try of work saved as it goes (steps/_practice.ts): files a few at a
 *  time, and the answer so far, as Stakwork's `save` takes them. */
export default defineStep({
  type: "stakwork/client/save",
  effect: "write",
  worker: true,
  description:
    "Saves to a try of work that is saved as it goes, as Stakwork's `save` takes it: { lease, answer?, attachments?, at?, add?, remove?, done? }. A file already saved, by its name and bytes, is not added again. Answers { ok, answer, files, saved }. One of this box's admins alone; nothing reaches Stakwork.",
  input: z.object({
    lease: z.string().min(1),
    answer: z.unknown().optional(),
    attachments: z.unknown().optional().describe("files to add: [{ name, mediaType?, data | upload }]"),
    at: z.string().optional().describe("add them before this saved file (its path)"),
    add: z
      .array(z.object({ name: z.string().min(1), mediaType: z.string().optional(), data: z.string().optional(), upload: z.string().optional(), at: z.number().int().min(0).optional() }))
      .max(200)
      .optional()
      .describe("files to add, each at its place in the list (0 first) or at the end"),
    remove: z.array(z.string()).max(200).optional().describe("saved files to take out, by path"),
    done: z.array(z.string()).max(2000).optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    return save(ctx, cfg);
  },
});
