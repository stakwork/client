import { z, defineStep } from "strut";
import { SKILL, byName, create, edit } from "./_graph.js";
import { Refused, STAKWORK, stakwork, whyOf } from "./_link.js";

/**
 * An app on this box that says `worker: stakwork/client` is published:
 * strut hands its `tasks:` block here (strut.yaml, `provides.human.declare`),
 * and it goes to Stakwork's box as written (`declare-work`). There the new
 * kinds of work are this customer's, switched off until Stakwork's staff
 * switch them on and set their pay.
 *
 * Strut runs this as its own call before it records the app's version: a
 * throw fails the publish with its message, so a refusal on Stakwork's box,
 * or a link that is down, fails it saying why, and the admin publishes
 * again.
 *
 * A kind of work with `start: <workflow>` is work a worker starts: its
 * accepted answer starts that workflow here (steps/_catch-up.ts). It is kept
 * on the skill's node as the app's (`declared_start`); one the link page
 * names (`start`) comes first. An app that leaves `start` out keeps the one
 * it named before, as Stakwork keeps a field an app leaves out.
 */
export default defineStep({
  type: "stakwork/client/declare",
  effect: "write",
  description:
    "Strut's own call when an app on this box with `worker: stakwork/client` is published: { app, title, tasks }, its tasks: block as written. Hands it to Stakwork's box (declare-work) and answers { created, changed }; a refusal there fails the publish.",
  input: z.object({ app: z.string().min(1), title: z.string().optional(), tasks: z.record(z.string(), z.unknown()) }),
  output: z.object({ created: z.array(z.string()), changed: z.array(z.string()) }),
  async run(cfg, ctx) {
    let out: any;
    try {
      out = await stakwork(ctx, STAKWORK.declareWork, { app: cfg.app, ...(cfg.title ? { title: cfg.title } : {}), tasks: cfg.tasks });
    } catch (err) {
      if (err instanceof Refused) throw new Error(`Stakwork: ${err.message}`);
      throw new Error(`Stakwork's box could not be reached, so this app's work was not declared there; publish it again: ${whyOf(err)}`);
    }
    for (const [name, raw] of Object.entries(cfg.tasks)) {
      const start = (raw as { start?: unknown } | null)?.start;
      if (typeof start !== "string" || !start.trim()) continue;
      const declared_start = start.trim();
      const have = await byName(ctx, SKILL, name);
      if (have?.properties.declared_start === declared_start) continue;
      const ref = have ?? (await create(ctx, SKILL, { name, declared_start }));
      if (have || !(ref as { made: boolean }).made) await edit(ctx, ref.ref_id, { declared_start });
    }
    return {
      created: Array.isArray(out?.created) ? out.created.map(String) : [],
      changed: Array.isArray(out?.changed) ? out.changed.map(String) : [],
    };
  },
});
