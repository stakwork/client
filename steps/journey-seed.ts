import { z, defineStep } from "strut";
import { JOURNEY, SKILL, byName, create, edit } from "./_graph.js";
import { KIND_FIELDS, strutOnly } from "./_journey.js";

/**
 * Strut's own call on a journey's throwaway copy of this box, once this
 * package and the pages are in: each kind of work `journey-read` read off
 * the box is set up here as it is there, and this box becomes the
 * journey's copy (StakworkClientJourney): its invited people try the work
 * as this box's admins do, and work a run asks for is a try here
 * (steps/_practice.ts). Nothing here reaches Stakwork: a copy has no link.
 *
 * `ask.start`: workflows strut starts once the copy is set up, such as one
 * whose `human` step asks for the work the journey tries.
 */
export default defineStep({
  type: "stakwork/client/journey-seed",
  effect: "write",
  description:
    "Strut's own call on a journey's copy: { ask: { start? }, task_types?, data: { kinds }, people: { <name>: { actor, invited } } }. Sets up each kind of work as the box has it, and lets the invited people try the work here. Answers { kinds, people, start? }. Never a page's or a person's.",
  input: z.object({
    ask: z.object({ start: z.array(z.string().min(1)).optional() }).passthrough(),
    task_types: z.array(z.unknown()).optional(),
    data: z.object({ kinds: z.array(z.object({ name: z.string().min(1) }).passthrough()) }).optional(),
    people: z.record(z.string(), z.object({ actor: z.string().min(1), invited: z.boolean() })),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    strutOnly(ctx, "journey-seed");
    const kinds = cfg.data?.kinds ?? [];
    for (const k of kinds) {
      const data = Object.fromEntries(KIND_FIELDS.filter((f) => typeof k[f] === "string" && k[f]).map((f) => [f, k[f] as string]));
      const have = await byName(ctx, SKILL, k.name);
      if (have) {
        if (Object.keys(data).length) await edit(ctx, have.ref_id, data);
      } else await create(ctx, SKILL, { name: k.name, ...data });
    }
    const people = Object.values(cfg.people)
      .filter((p) => p.invited)
      .map((p) => p.actor);
    const journey = await byName(ctx, JOURNEY, "copy");
    if (journey) await edit(ctx, journey.ref_id, { people: JSON.stringify(people) });
    else await create(ctx, JOURNEY, { name: "copy", people: JSON.stringify(people), made_at: Date.now() });
    const start = cfg.ask.start?.length ? cfg.ask.start : undefined;
    return { kinds: kinds.map((k) => k.name), people, ...(start ? { start } : {}) };
  },
});
