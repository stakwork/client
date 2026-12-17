import { z, defineStep } from "strut";
import { SKILL, byName, checkOf, find, startOf, type Node } from "./_graph.js";
import { KIND_FIELDS, strutOnly, type KindSetup } from "./_journey.js";
import { workflowThere } from "./_page.js";

/**
 * Strut asks, on this box, before it makes a journey's copy of it: each kind
 * of work the journey names (its `seed.task_types`, by name, or written in
 * the journey as `{ name, ...what a page declares }`), as this box has it:
 * what its page declares, and the workflows it names: its check, and the
 * workflow it starts. Those workflows go to the copy too, and so do the
 * ones the journey asks the copy to start (`ask.start`: a run whose `human`
 * step asks for the work). A journey that names none takes every kind of
 * work a page here declares.
 */
export default defineStep({
  type: "stakwork/client/journey-read",
  effect: "read",
  description:
    "Strut's own call, on the box a journey is asked on: { ask: { start? }, task_types? }, each a kind of work by name or written inline ({ name, ...its tasks: entry }). Answers { data: { kinds }, workflows }: each kind as this box has it, its check and start workflows, and the workflows the journey starts. Never a page's or a person's.",
  input: z.object({
    ask: z.object({ start: z.array(z.string().min(1)).optional() }).passthrough(),
    task_types: z.array(z.union([z.string().min(1), z.object({ name: z.string().min(1) }).passthrough()])).optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    strutOnly(ctx, "journey-read");
    const kinds: KindSetup[] = [];
    const take = (node: Node): KindSetup => {
      const p = node.properties;
      return { name: node.name!, ...Object.fromEntries(KIND_FIELDS.filter((k) => typeof p[k] === "string" && p[k]).map((k) => [k, p[k]])) };
    };
    if (!cfg.task_types?.length) {
      for (const node of await find(ctx, SKILL, {}, { limit: 500 })) if (node.properties.declared_task) kinds.push(take(node));
    }
    for (const t of cfg.task_types ?? []) {
      if (typeof t === "string") {
        const node = await byName(ctx, SKILL, t);
        if (!node) throw new Error(`unknown_type: no page here declares ${t}`);
        kinds.push(take(node));
        continue;
      }
      // Written in the journey: as a page declares it, over what this box has of it.
      const { name, ...declared } = t as { name: string } & Record<string, unknown>;
      const here = await byName(ctx, SKILL, name);
      const start = typeof declared.start === "string" && declared.start ? declared.start : undefined;
      const check = typeof declared.check === "string" && declared.check ? declared.check : undefined;
      kinds.push({ ...(here ? take(here) : { name }), declared_task: JSON.stringify(declared), ...(start ? { declared_start: start } : {}), ...(check ? { declared_check: check } : {}) });
    }
    const workflows = new Set<string>();
    for (const w of cfg.ask.start ?? []) {
      if ((await workflowThere(ctx, w)) === false) throw new Error(`unknown_workflow: the journey starts ${w}, and there is no such workflow here`);
      workflows.add(w);
    }
    for (const k of kinds) {
      for (const w of [checkOf(k), startOf(k)]) if (w && (await workflowThere(ctx, w)) !== false) workflows.add(w);
    }
    return { data: { kinds }, workflows: [...workflows] };
  },
});
