import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";

/** Lists one of this customer's skills' test questions at Stakwork, with accuracy stats and low-supply warnings. */
export default defineStep({
  type: "stakwork/client/tests",
  effect: "read",
  description:
    "Lists a skill's test questions (`skill`) at Stakwork, oldest first: { tests: [{ id, skill, practice, show, files, expected, explain?, made, answered, right }], warnings? }. For this box's admins.",
  input: z.object({ skill: z.string().min(1) }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "tests");
    return stakwork(ctx, STAKWORK.tests, cfg);
  },
});
