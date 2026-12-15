import { z, defineStep } from "strut";
import { SKILL, byName, create, edit } from "./_graph.js";
import { adminOnly, workflowThere } from "./_page.js";

/**
 * The page names a skill's workflows here: the one that checks its answers
 * (given `{ skill, task, show, answer, attachments }`, it says `{ ok, why? }`),
 * and, for work workers start, the one an accepted answer starts, whose
 * first step is this skill's `human` step. `null` takes one off.
 */
export default defineStep({
  type: "stakwork/client/save-skill",
  effect: "write",
  description: "Names a Stakwork skill's workflows on this box: { name, check?, start? }; null takes one off. For this box's admins.",
  input: z.object({
    name: z.string().trim().min(1),
    check: z.string().trim().nullable().optional(),
    start: z.string().trim().nullable().optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "save-skill");
    for (const key of ["check", "start"] as const) {
      const name = cfg[key];
      if (name && (await workflowThere(ctx, name)) === false) throw new Error(`unknown_workflow: no workflow ${name} on this box`);
    }
    const set: Record<string, unknown> = {};
    const unset: string[] = [];
    for (const key of ["check", "start"] as const) {
      if (cfg[key] === undefined) continue;
      if (cfg[key]) set[key] = cfg[key];
      else unset.push(key);
    }
    const have = await byName(ctx, SKILL, cfg.name);
    if (have) await edit(ctx, have.ref_id, set, unset.filter((k) => k in have.properties));
    else await create(ctx, SKILL, { name: cfg.name, ...set });
    const p = (await byName(ctx, SKILL, cfg.name))?.properties ?? {};
    return { name: cfg.name, check: p.check ?? null, start: p.start ?? null };
  },
});
