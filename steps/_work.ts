/**
 * What the page shows of this customer's work on Stakwork's box (apps/link,
 * "Stakwork"): their tasks there, each with the run here it belongs to,
 * read through the link. Stakwork's box answers for this customer's work
 * alone, workers by label.
 */
import { ASK, CHECK, START, byName, find } from "./_graph.js";

/** The run here a Stakwork task belongs to: the one whose human step asked
 *  it, or the one an accepted answer to work a worker started began. */
export async function runOf(ctx: any, task: string): Promise<{ workflow: string; runId: string } | undefined> {
  const asked = (await find(ctx, ASK, { task }, { limit: 1 }))[0]?.properties;
  if (asked?.workflow && asked?.run_id) return { workflow: String(asked.workflow), runId: String(asked.run_id) };
  const started = (await byName(ctx, START, task))?.properties;
  if (started?.workflow && started?.run_id) return { workflow: String(started.workflow), runId: String(started.run_id) };
  return undefined;
}

/** What this box's checks said of a task's answers, oldest first. */
export async function checksOf(ctx: any, task: string): Promise<Array<Record<string, unknown>>> {
  const checks = await find(ctx, CHECK, { task }, { orderBy: "made_at", limit: 50 });
  return checks.map((c) => {
    const p = c.properties;
    return {
      status: String(p.status),
      ...(typeof p.ok === "boolean" ? { ok: p.ok } : {}),
      ...(p.why ? { why: String(p.why) } : {}),
      ...(p.by ? { by: String(p.by) } : {}),
      ...(p.workflow ? { workflow: String(p.workflow) } : {}),
      ...(p.run_id ? { runId: String(p.run_id) } : {}),
      at: Number(p.made_at),
    };
  });
}
