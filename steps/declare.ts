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
 * The page names the workflows here that each kind of work uses, kept on
 * the skill's node:
 * - `start: <workflow>` (`declared_start`) makes it work a worker starts:
 *   its accepted answer starts that workflow here (steps/_catch-up.ts).
 *   Stakwork is told it too, so it knows the work is a worker's to start.
 * - `check: <workflow>` (`declared_check`) checks each answer before it is
 *   accepted (steps/_catch-up.ts). It stays here: Stakwork's box is never
 *   told it, and refuses an app that says how its work is checked.
 *   `check: null` takes it off.
 * One the app leaves out keeps the one it named before, as Stakwork keeps a
 * field an app leaves out.
 */
export default defineStep({
  type: "stakwork/client/declare",
  effect: "write",
  description:
    "Strut's own call when an app on this box with `worker: stakwork/client` is published: { app, title, tasks }, its tasks: block as written. Hands it to Stakwork's box (declare-work), each kind of work's `check` kept here alone, and answers { created, changed }; a refusal there fails the publish. With no link to Stakwork's box at all, the work is kept here alone.",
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
      out = await stakwork(ctx, STAKWORK.declareWork, { app: cfg.app, ...(cfg.title ? { title: cfg.title } : {}), tasks: withoutChecks(cfg.tasks) });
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

/** The block as Stakwork's box is told it: each kind of work's `check` is a
 *  workflow here, and this box's alone. */
function withoutChecks(tasks: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(tasks).map(([name, t]) => {
      if (!t || typeof t !== "object" || Array.isArray(t)) return [name, t];
      const { check: _, ...rest } = t as Record<string, unknown>;
      return [name, rest];
    }),
  );
}

/** A kind of work's `check`: a workflow's name, null to take it off, or
 *  undefined when the app leaves it out. */
function checkNamed(name: string, check: unknown): string | null | undefined {
  if (check === undefined || check === null) return check;
  if (typeof check === "string" && check.trim()) return check.trim();
  throw new Error(`${name}.check: the name of a workflow on this box that checks its answers, or null for none`);
}

/** What declaring these keeps here, read first and written once the
 *  declaration stands: each kind of work as the app wrote it, and its
 *  workflows here. */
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
    const declared_check = checkNamed(name, now.check);
    if (p?.declared_app && p.declared_app !== app) theirs.push([name, String(p.declared_app)]);
    if (!p?.declared_task) created.push(name);
    else if (p.declared_task !== declared_task) changed.push(name);
    const data = { declared_app: app, declared_task, ...(declared_start ? { declared_start } : {}), ...(declared_check ? { declared_check } : {}) };
    // None: neither the page's nor one named on the Stakwork page before.
    const unset = declared_check === null ? ["declared_check", "check"].filter((k) => p?.[k]) : [];
    if (p && !unset.length && Object.entries(data).every(([k, v]) => p[k] === v)) continue;
    writes.push(async () => {
      const ref = have ?? (await create(ctx, SKILL, { name, ...data }));
      if (have || !(ref as { made: boolean }).made) await edit(ctx, ref.ref_id, data, unset);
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
