/**
 * ASKS: what this box asked Stakwork's workers, one node each
 * (`StakworkClientAsk`), named by the workflow, run and step that asked.
 *
 * A run's `human` step asks here (steps/ask.ts) each time it runs: when the
 * run first reaches it, and again each time it wakes. The first ask hands the
 * task to Stakwork's box and the run parks; Stakwork's box tells this one
 * when the task changes (steps/changed.ts), which records the answer here
 * and wakes the run, whose next ask finds it.
 *
 *   handing     being handed to Stakwork (or the link was down: tried again)
 *   open        Stakwork has it, under its id (`task`)
 *   cancelling  the run was cancelled, and Stakwork's box has not heard yet
 *   accepted    answered: `answer`, `by`, and its files in the run
 *   ended       ended without an answer, saying why
 */
import { ASK, START, byName, find, json, type Node } from "./_graph.js";

/** 32 hex of the SHA-256 of some text. */
export async function hash(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** An ask's id here: its run parks on it, and Stakwork's box keeps it as
 *  the task's `ref`. */
export const askId = async (workflow: string, runId: string, path: string): Promise<string> => `a${await hash(`${workflow}\n${runId}\n${path}`)}`;

/** A hand-out this old that never finished is tried again. */
export const HANDING_MS = 60_000;
/** A start this old that never finished is tried again (steps/_catch-up.ts). */
export const STARTING_MS = 5 * 60_000;

/** The package's own workflow that runs a skill's check on an answer. */
export const CHECK_WORKFLOW = "stakwork/client/check";

/** What the `ask` step answers for an ask as it stands: still open, its
 *  answer, or a throw that fails the `human` step with why it ended. */
export function answerOf(ask: Node): { status: "open"; id: string } | { status: "settled"; output: Record<string, unknown> } {
  const p = ask.properties;
  if (p.status === "accepted") {
    const attachments = json(p.attachments) as unknown[] | undefined;
    const answers = json(p.answers) as unknown[] | undefined;
    return { status: "settled", output: { answer: json(p.answer) ?? null, by: String(p.by ?? ""), task: String(p.task ?? ask.name), ...(answers?.length ? { answers } : {}), ...(attachments?.length ? { attachments } : {}) } };
  }
  if (p.status === "ended") throw new Error(String(p.why || `task_ended: the task for ${p.skill} ended without an answer`));
  return { status: "open", id: ask.name! };
}

/** Is a run being started here for an answer to work a worker started, of
 *  this workflow, whose ask is not recorded yet? Its first ask waits for it
 *  instead of handing the work out again (steps/_catch-up.ts `startFor`). */
export async function startPending(ctx: any, workflow?: string): Promise<boolean> {
  const starting = await find(ctx, START, { ...(workflow ? { workflow } : {}), status: "starting" }, { limit: 20 });
  const now = Date.now();
  return starting.some((s) => now - Number(s.properties.made_at) < STARTING_MS);
}

/** The ask a task of Stakwork's answers: by its `key`, which is this box's
 *  id for it, else by Stakwork's id. */
export async function askOf(ctx: any, task: { id: string; key?: string | null }): Promise<Node | undefined> {
  if (task.key) return byName(ctx, ASK, task.key);
  return (await find(ctx, ASK, { task: task.id }, { limit: 1 }))[0];
}

/** Tell a run its ask may have changed: it wakes and asks again. A wake for
 *  a run that does not wait is dropped. */
export function wake(ctx: any, workflow: unknown, runId: unknown): void {
  if (typeof workflow === "string" && typeof runId === "string") ctx?.services?.parking?.wake?.(workflow, runId);
}
