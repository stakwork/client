import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";

/** The page switches a kind of this customer's work on or off at Stakwork,
 *  sets what it pays a worker, and configures voting/consensus (`copies`).
 *  Who may take it stays Stakwork's. */
export default defineStep({
  type: "stakwork/client/set-work",
  effect: "write",
  description:
    "Switches one of this customer's kinds of work on or off at Stakwork, sets what it pays a worker in sats (for each page, on work that pays by the page), and sets voting/consensus rules (`copies: { max, agree, maxAttempts? }`, or `null` for one worker a task): { name, enabled?, paySats?, copies? }, a field left out as it was. Answers the work as Stakwork's box keeps it. For this box's admins.",
  input: z.object({
    name: z.string().min(1),
    enabled: z.boolean().optional(),
    paySats: z.number().int().min(0).optional(),
    copies: z.unknown().optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "set-work");
    return stakwork(ctx, STAKWORK.setWork, cfg);
  },
});
