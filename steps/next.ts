import { z, defineStep } from "strut";
import { next } from "./_practice.js";

/**
 * A work page on this box asks for work: a try of it, for one of this box's
 * admins (steps/_practice.ts). Nothing of it reaches Stakwork. Stakwork's
 * workers use the copy of the page Stakwork's box keeps, whose worker steps
 * are Stakwork's own.
 */
export default defineStep({
  type: "stakwork/client/next",
  effect: "write",
  worker: true,
  description:
    "A work page on this box asks for work, as Stakwork's `next` takes it: { type?, wait?, lease?, from?, task? }. Answers a try of it for one of this box's admins, marked practice and unpaid, in the page's task shape, or { none: true }. " +
    "Work saved as it goes, and work a worker starts, are tried by naming them (`type`); work this box's workflows ask for has nothing to try here. Nothing reaches Stakwork.",
  input: z.object({
    type: z.string().optional().describe("only work of this kind"),
    wait: z.number().int().min(0).max(25).optional().describe("while nothing waits, hold the ask up to this many seconds"),
    lease: z.string().optional().describe("work of theirs they name: that one or nothing"),
    from: z.string().optional().describe("work of theirs that was sent back, to fix: the same as lease"),
    task: z.string().optional().describe("work of theirs they name, by its id: the same as lease"),
    invite: z.string().optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    return next(ctx, cfg);
  },
});
