import { z, defineStep } from "strut";
import { adminOnly } from "./_page.js";

/** The page's choice of workflows: this box's own, by name, apart from this
 *  package's. */
export default defineStep({
  type: "stakwork/client/workflows",
  effect: "read",
  description: "This box's workflows a skill may name: { workflows: [{ name, description? }] }. For this box's admins.",
  input: z.object({ query: z.string().optional() }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "workflows");
    const authoring = ctx?.services?.authoring;
    if (!authoring?.listWorkflows) return { workflows: [] };
    const out = (await authoring.listWorkflows(cfg.query ?? "", 500)) as { workflows?: Array<{ name: string; description?: string }> };
    const workflows = (out?.workflows ?? []).filter((w) => !w.name.startsWith("stakwork/client/")).map((w) => ({ name: w.name, ...(w.description ? { description: w.description } : {}) }));
    return { workflows };
  },
});
