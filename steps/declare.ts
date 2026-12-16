import { z, defineStep } from "strut";
import { SKILL, byName, create, edit, json } from "./_graph.js";
import { PEER, Refused, STAKWORK, stakwork, whyOf } from "./_link.js";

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
 * Each kind of work is kept here too, as the app wrote it, on its skill's
 * node (`declared_app`, `declared_task`): what a try of it on this box is
 * handed (steps/_practice.ts). A field the app leaves out keeps what it
 * said before, as Stakwork keeps it.
 *
 * A box with no record for Stakwork's box at all (a journey's throwaway
 * copy of this one) keeps the work here alone, and the publish goes on.
 * Another app here that declares the same work is refused, as Stakwork
 * refuses it.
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
    "Strut's own call when an app on this box with `worker: stakwork/client` is published: { app, title, tasks }, its tasks: block as written. Hands it to Stakwork's box (declare-work) and answers { created, changed }; a refusal there fails the publish. With no link to Stakwork's box at all, the work is kept here alone.",
  input: z.object({ app: z.string().min(1), title: z.string().optional(), tasks: z.record(z.string(), z.unknown()) }),
  output: z.object({ created: z.array(z.string()), changed: z.array(z.string()) }),
  async run(cfg, ctx) {
    const kept = await keptHere(ctx, cfg.app, cfg.tasks);
    if (!(await linked(ctx))) {
      if (kept.theirs.length) throw new Error(`${kept.theirs.map(([name, app]) => `${name} is ${app}'s work`).join("; ")}: another app here declares it`);
      await kept.write();
      return { created: kept.created, changed: kept.changed };
    }
    let out: any;
    try {
      out = await stakwork(ctx, STAKWORK.declareWork, { app: cfg.app, ...(cfg.title ? { title: cfg.title } : {}), tasks: cfg.tasks });
    } catch (err) {
      if (err instanceof Refused) throw new Error(`Stakwork: ${err.message}`);
      throw new Error(`Stakwork's box could not be reached, so this app's work was not declared there; publish it again: ${whyOf(err)}`);
    }
    await kept.write();
    return {
      created: Array.isArray(out?.created) ? out.created.map(String) : [],
      changed: Array.isArray(out?.changed) ? out.changed.map(String) : [],
    };
  },
});

/** Does this box keep a record for Stakwork's box? A server that cannot
 *  say is taken as linked, so a link that is down still fails the publish. */
async function linked(ctx: any): Promise<boolean> {
  const peers = ctx?.services?.peers;
  if (typeof peers?.list !== "function") return true;
  try {
    return ((await peers.list()) as Array<{ id: string }>).some((p) => p.id === PEER);
  } catch {
    return true;
  }
}

/** What declaring these keeps here, read first and written once the
 *  declaration stands: each kind of work as the app wrote it, and its start. */
async function keptHere(ctx: any, app: string, tasks: Record<string, unknown>) {
  const created: string[] = [];
  const changed: string[] = [];
  const theirs: Array<[string, string]> = [];
  const writes: Array<() => Promise<unknown>> = [];
  for (const [name, raw] of Object.entries(tasks)) {
    const have = await byName(ctx, SKILL, name);
    const p = have?.properties;
    // A field the app leaves out keeps what it said before, as on Stakwork's box.
    const was = json(p?.declared_task);
    const now = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const declared_task = JSON.stringify(was && typeof was === "object" && p?.declared_app === app ? { ...was, ...now } : now);
    const start = now.start;
    const declared_start = typeof start === "string" && start.trim() ? start.trim() : undefined;
    if (p?.declared_app && p.declared_app !== app) theirs.push([name, String(p.declared_app)]);
    if (!p?.declared_task) created.push(name);
    else if (p.declared_task !== declared_task) changed.push(name);
    const data = { declared_app: app, declared_task, ...(declared_start ? { declared_start } : {}) };
    if (p && Object.entries(data).every(([k, v]) => p[k] === v)) continue;
    writes.push(async () => {
      const ref = have ?? (await create(ctx, SKILL, { name, ...data }));
      if (have || !(ref as { made: boolean }).made) await edit(ctx, ref.ref_id, data);
    });
  }
  return {
    created,
    changed,
    theirs,
    write: async () => {
      for (const w of writes) await w();
    },
  };
}
