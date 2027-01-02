import { z, defineStep } from "strut";
import { ASK, byName, create, edit, type Node } from "./_graph.js";
import { HANDING_MS, answerOf, askId, startPending } from "./_asks.js";
import { cancelAt } from "./_cancel.js";
import { resolveFiles, sendable } from "./_files.js";
import { Refused, STAKWORK, stakwork, whyOf } from "./_link.js";
import { askHere, onCopy } from "./_practice.js";

/**
 * Strut's `human` step asks here (strut.yaml, `provides.human.ask`): each
 * time that step runs, when the run first reaches it and again every time
 * the run wakes. The first ask hands the task to Stakwork's box
 * (`hand-out`) with its files, and the run parks on it; every later one
 * finds it here, as Stakwork's box last said (steps/_catch-up.ts).
 *
 * A refusal from Stakwork's box (a skill that is not this customer's, one
 * that is switched off) fails the step with its reason. A link that is down
 * is not a refusal: the run waits, and the check-in tries again.
 *
 * Work done live on a paired device here names it in `show.device`: only
 * that device may join the worker's room (steps/live-ticket.ts), and its id
 * stays on this box.
 *
 * On a journey's throwaway copy of this box, the work is a try here
 * instead (steps/_practice.ts): the journey's people take it, and nothing
 * goes to Stakwork.
 */
export default defineStep({
  type: "stakwork/client/ask",
  effect: "write",
  description:
    "Answers strut's human step on a customer's box: hands the task to Stakwork's workers, with the run's files it names, or finds the one it handed out, and says whether it is still open or what its answer is.",
  input: z.object({
    task: z.string().describe("the skill's name on Stakwork"),
    show: z.unknown().optional(),
    files: z.array(z.string()).optional(),
    withinHours: z.number().positive().optional(),
    copies: z.number().int().optional(),
    workflow: z.string(),
    runId: z.string(),
    path: z.string(),
    job: z.string().optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    const id = await askId(cfg.workflow, cfg.runId, cfg.path);
    let ask = await byName(ctx, ASK, id);
    if (!ask) {
      // A run this box started for an answer to work a worker started: its
      // answer is being recorded. It waits for it instead of handing out.
      if (await startPending(ctx, cfg.workflow)) return { status: "open", id };
      if (cfg.job && cfg.files?.length) throw new Error("task_files: a job's files are not sent to Stakwork: name the run's own files");
      const device = deviceOf(cfg.show);
      const made = await create(ctx, ASK, { name: id, skill: cfg.task, workflow: cfg.workflow, run_id: cfg.runId, path: cfg.path, ...(device ? { device } : {}), status: "handing", made_at: Date.now() });
      ask = await byName(ctx, ASK, id);
      if (!ask) throw new Error(`stakwork/client: the ask ${id} was not made`);
      // Another ask of this step is handing it out at this moment.
      if (!made.made) return answerOf(ask);
      return handOut(ctx, ask, cfg);
    }
    if (ask.properties.status === "handing" && Date.now() - Number(ask.properties.made_at) >= HANDING_MS) return handOut(ctx, ask, cfg);
    return answerOf(ask);
  },
});

/** The paired device here that a live task is about: `show.device`. */
const deviceOf = (show: unknown): string | undefined => {
  const device = (show as { device?: unknown } | null | undefined)?.device;
  return typeof device === "string" && device ? device : undefined;
};

/** What the worker is shown: all but the device's id, which stays here. */
const shownOf = (show: unknown): unknown => {
  if (!deviceOf(show)) return show ?? null;
  const { device: _here, ...rest } = show as Record<string, unknown>;
  return rest;
};

/** Hand the task to Stakwork's box. Its `key` is this ask's id, so a
 *  hand-out tried again answers the same task. */
async function handOut(ctx: any, ask: Node, cfg: { task: string; show?: unknown; files?: string[]; withinHours?: number; copies?: number; runId: string }) {
  if (await onCopy(ctx)) {
    try {
      return await askHere(ctx, ask, cfg);
    } catch (err) {
      await edit(ctx, ask.ref_id, { status: "ended", why: whyOf(err), settled_at: Date.now() });
      throw err;
    }
  }
  let files: Array<{ name: string; mediaType: string; data: string }>;
  try {
    files = cfg.files?.length ? await sendable(ctx, cfg.runId, await resolveFiles(ctx, cfg.runId, cfg.files)) : [];
  } catch (err) {
    await edit(ctx, ask.ref_id, { status: "ended", why: whyOf(err), settled_at: Date.now() });
    throw err;
  }
  let out: { id?: string };
  try {
    out = await stakwork(ctx, STAKWORK.handOut, {
      skill: cfg.task,
      show: shownOf(cfg.show),
      ...(files.length ? { files } : {}),
      ...(cfg.withinHours !== undefined ? { withinHours: cfg.withinHours } : {}),
      ...(cfg.copies !== undefined ? { copies: cfg.copies } : {}),
      key: ask.name,
    });
  } catch (err) {
    if (err instanceof Refused) {
      await edit(ctx, ask.ref_id, { status: "ended", why: whyOf(err), settled_at: Date.now() });
      throw new Error(whyOf(err));
    }
    // The link is down: the run waits, and the check-in wakes it to try again.
    await edit(ctx, ask.ref_id, { made_at: Date.now(), why: whyOf(err) });
    return { status: "open" as const, id: ask.name! };
  }
  const task = String(out?.id ?? "");
  if (!task) throw new Error("stakwork/client: Stakwork's box handed out the task and gave no id for it");
  // The run was cancelled while the task was being handed out: cancel it there too.
  const now = await byName(ctx, ASK, ask.name!);
  if (now?.properties.status === "ended") {
    await edit(ctx, ask.ref_id, { task });
    await cancelAt(ctx, { ...now, properties: { ...now.properties, task } });
    return answerOf((await byName(ctx, ASK, ask.name!)) ?? now);
  }
  await edit(ctx, ask.ref_id, { task, status: "open" }, ["why"]);
  return { status: "open" as const, id: ask.name! };
}
