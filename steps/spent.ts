import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";

/** The page's Spent: what this customer's work paid Stakwork's workers, by month. */
export default defineStep({
  type: "stakwork/client/spent",
  effect: "read",
  description: "What this customer's work paid Stakwork's workers, by month: { months: [{ month: \"YYYY-MM\", msat, answers, skills: [{ skill, msat, answers }] }], msat }, newest first, the last `months` (12 when left out). For this box's admins.",
  input: z.object({ months: z.number().int().min(1).max(36).optional() }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "spent");
    return stakwork(ctx, STAKWORK.spent, cfg);
  },
});
