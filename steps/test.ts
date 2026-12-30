import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";

/** Reads one test question of this customer's skill at Stakwork, with anonymized worker turns. */
export default defineStep({
  type: "stakwork/client/test",
  effect: "read",
  description:
    "Reads one test question (`id`) at Stakwork: { test, turns }, with workers shown by label. For this box's admins.",
  input: z.object({ id: z.string().min(1) }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "test");
    return stakwork(ctx, STAKWORK.test, cfg);
  },
});
