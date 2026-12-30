import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";

/** Creates or updates a test question for one of this customer's skills at Stakwork. */
export default defineStep({
  type: "stakwork/client/save-test",
  effect: "write",
  description:
    "Writes a test question for one of this customer's skills at Stakwork: { id?, skill?, show?, files?, expected?, practice?, explain? }. For this box's admins.",
  input: z.object({
    id: z.string().optional(),
    skill: z.string().min(1).optional(),
    show: z.unknown().optional(),
    files: z.unknown().optional(),
    expected: z.unknown().optional(),
    practice: z.boolean().optional(),
    explain: z.string().trim().min(1).max(2000).nullable().optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "save-test");
    return stakwork(ctx, STAKWORK.saveTest, cfg);
  },
});
