/**
 * CATCHING UP with Stakwork's box. Its `changed { since }` says which of
 * this customer's tasks changed since the last look; each is acted on here:
 *
 * - WAITING for this customer's OK: when the skill it waits on
 *   (`checking`) names a check workflow here, the check runs
 *   (stakwork/client/check, which ends by calling `review` on Stakwork's
 *   box). Without one, the customer marks it on Stakwork's page.
 * - SETTLED (accepted): the answer's files are brought into the run that asked, the
 *   answer is recorded, and the run wakes and goes on with it. For work a
 *   worker started there is no such run: the skill's workflow here starts
 *   (`ctx.services.humanStart`, as its owner) and its first `human` step is
 *   answered at once with the answer.
 * - ENDED without an answer (expired, cancelled, failed, disputed): the
 *   run's `human` step fails, saying why.
 *
 * Stakwork's box calls `changed` here at once after each change
 * (steps/changed.ts), and the check-in reads it every minute
 * (steps/check-in.ts), which only catches what a missed call left behind.
 * So the same change may be read twice, or by both at once: everything
 * here holds a thing by making its node first ("one create wins") or
 * writes the same thing again. `since` moves on only when every change it
 * read was acted on. Every answer waiting now is listed whatever `since`
 * is, so one whose verdict was lost is seen again.
 *
 * The shapes are Stakwork's (stakwork/stakwork `customers-contract.md`).
 */
import { ASK, CHECK, LINK, SKILL, START, byName, create, edit, find, json, startOf, type Node } from "./_graph.js";
import { CHECK_WORKFLOW, HANDING_MS, STARTING_MS, askId, askOf, hash, wake } from "./_asks.js";
import { cancelAt } from "./_cancel.js";
import { saveAnswerFiles, type Listed, type Saved } from "./_files.js";
import { practiceVerdict } from "./_practice.js";
import { PEER, Refused, STAKWORK, stakwork, whyOf } from "./_link.js";

/** One of this customer's tasks as Stakwork's `changed` lists it. */
export interface Changed {
  id: string;
  /** This box's id for it (its ask), when this box handed it out. */
  key?: string;
  skill: string;
  status: "waiting" | "settled" | "expired" | "cancelled" | "failed" | "disputed" | string;
  /** Work a worker started: this box did not hand it out. */
  started?: true;
  show?: unknown;
  answer?: unknown;
  attachments?: Listed[];
  // waiting
  /** The worker's label, the same for them every time. */
  worker?: string;
  /** When the answer was handed in (again, after a fix). */
  handed?: number;
  /** The skill whose OK it waits on: `review`'s `skill`. */
  checking?: string;
  // settled and ended
  /** When it was accepted, or ended. */
  at?: number;
  // settled
  by?: string;
  answers?: unknown[];
  // ended
  why?: string;
}

/** Ended without an answer. */
const ENDED = new Set(["expired", "cancelled", "failed", "disputed"]);

/** What one catch-up did. */
export interface CaughtUp {
  ok: boolean;
  changed: number;
  errors: string[];
  error?: string;
}

/** The link's node, made the first time. */
async function linkNode(ctx: any): Promise<Node> {
  const have = await byName(ctx, LINK, PEER);
  if (have) return have;
  await create(ctx, LINK, { name: PEER });
  const made = await byName(ctx, LINK, PEER);
  if (!made) throw new Error("stakwork/client: the link's record was not made");
  return made;
}

/** Accepted and ended tasks, one catch-up at a time on this box: a second
 *  waits for the first, so an answer's files are brought in once. */
let running: Promise<unknown> = Promise.resolve();

/**
 * Read what changed on Stakwork's box since the last look, and act on it.
 * An answer that waits for OK has its check started at once, never behind
 * another catch-up: its worker is waiting for the verdict, and a check is
 * held by its node, so two catch-ups never start it twice. The rest waits
 * its turn. Never throws for the link: what went wrong is recorded on it,
 * for the page.
 */
export async function catchUp(ctx: any): Promise<CaughtUp> {
  const link = await linkNode(ctx);
  const since = json(link.properties.since);
  const now = Date.now();
  let out: { at?: unknown; tasks?: Changed[] };
  try {
    out = await stakwork(ctx, STAKWORK.changed, since === undefined ? {} : { since });
  } catch (err) {
    const error = whyOf(err);
    await edit(ctx, link.ref_id, { ok: false, error, checked_at: now });
    return { ok: false, changed: 0, errors: [], error };
  }
  const tasks = (Array.isArray(out?.tasks) ? out.tasks : []).filter((t) => t?.id && t.skill);
  const errors: string[] = [];
  for (const t of tasks.filter((t) => t.status === "waiting")) {
    try {
      await checkAnswer(ctx, t);
    } catch (err) {
      errors.push(`${t.skill} (${t.id}): ${whyOf(err)}`);
    }
  }
  const next = running.then(() => theRest(ctx, link, now, out, tasks, errors));
  running = next.catch(() => undefined);
  return next;
}

async function theRest(ctx: any, link: Node, now: number, out: { at?: unknown }, tasks: Changed[], errors: string[]): Promise<CaughtUp> {
  // The next look reads again from the oldest settled or ended task that
  // could not be acted on (an answer that waits is listed every time).
  let from = typeof out?.at === "number" ? out.at : undefined;
  for (const t of tasks) {
    try {
      if (t.status === "settled") await settled(ctx, t);
      else if (ENDED.has(t.status)) await ended(ctx, t);
    } catch (err) {
      errors.push(`${t.skill} (${t.id}): ${whyOf(err)}`);
      if (typeof t.at === "number" && from !== undefined) from = Math.min(from, t.at);
    }
  }
  errors.push(...(await retry(ctx)));
  await edit(
    ctx,
    link.ref_id,
    {
      ok: true,
      ok_at: now,
      checked_at: now,
      ...(errors.length ? { error: errors.join("\n") } : {}),
      ...(from !== undefined ? { since: JSON.stringify(from) } : {}),
    },
    errors.length ? [] : ["error"],
  );
  return { ok: true, changed: tasks.length, errors };
}

// ── an answer waiting for OK: this box's check ──────────────────────────

async function checkAnswer(ctx: any, t: Changed): Promise<void> {
  const skill = t.checking || t.skill;
  const workflow = (await byName(ctx, SKILL, skill))?.properties.check;
  // No check here: the customer marks it OK on Stakwork's page.
  if (typeof workflow !== "string" || !workflow) return;
  // One check an answer and skill: the task, its worker, when they handed it in.
  const name = `c${await hash(`${t.id}\n${t.worker ?? ""}\n${t.handed ?? ""}\n${skill}`)}`;
  const made = await create(ctx, CHECK, {
    name,
    task: t.id,
    skill,
    ...(t.worker ? { by: t.worker } : {}),
    workflow,
    status: "starting",
    show: JSON.stringify(t.show ?? null),
    answer: JSON.stringify(t.answer ?? null),
    attachments: JSON.stringify(t.attachments ?? []),
    made_at: Date.now(),
  });
  // This answer's check is already started (or done).
  if (!made.made) return;
  await launchCheck(ctx, made.ref_id, name);
}

/** Start the package's check workflow on one recorded check. */
export async function launchCheck(ctx: any, ref_id: string, name: string): Promise<void> {
  const runs = ctx?.services?.runs;
  try {
    if (!runs?.launch) throw new Error("this server starts no runs from a step");
    const { runId } = await runs.launch({ workflow: CHECK_WORKFLOW, input: { check: name }, key: name });
    await edit(ctx, ref_id, { run_id: runId });
  } catch (err) {
    await edit(ctx, ref_id, { status: "failed", why: `the check could not start: ${whyOf(err)}` });
    throw err;
  }
}

// ── an answer accepted ──────────────────────────────────────────────────

/** What an accepted answer records on its ask. */
const answered = (t: Changed, attachments: unknown[]) => ({
  task: t.id,
  status: "accepted",
  answer: JSON.stringify(t.answer ?? null),
  by: String(t.by ?? ""),
  ...(t.answers?.length ? { answers: JSON.stringify(t.answers) } : {}),
  attachments: JSON.stringify(attachments),
  settled_at: Date.now(),
});

async function settled(ctx: any, t: Changed): Promise<void> {
  const ask = await askOf(ctx, t);
  if (ask) {
    const p = ask.properties;
    if (p.status === "accepted" || p.status === "ended") return;
    const attachments = await saveAnswerFiles(ctx, String(p.run_id), t.id, t.attachments ?? []);
    await edit(ctx, ask.ref_id, answered(t, attachments), ["why"]);
    wake(ctx, p.workflow, p.run_id);
    return;
  }
  // Work a worker started: its workflow here starts with the answer. Any
  // other with no ask here is one nothing here waits on any more.
  if (t.started) await startFor(ctx, t);
}

/**
 * Work a worker started (customers.md, "the dissertation scanner"): the
 * answer starts the skill's workflow here, whose first step is the `human`
 * step of this skill, and that step is answered at once. A try of it on
 * this box (steps/_practice.ts) starts it too, with files of this box's
 * own (`files`). One run an answer:
 * its node (`StakworkClientStart`) is made before the run starts, and while
 * it is `starting` the run's first ask waits instead of handing the work
 * out (steps/ask.ts).
 */
export async function startFor(
  ctx: any,
  t: Changed,
  files: (runId: string) => Promise<Saved[]> = (runId) => saveAnswerFiles(ctx, runId, t.id, t.attachments ?? []),
): Promise<{ workflow: string; runId: string } | undefined> {
  const workflow = startOf((await byName(ctx, SKILL, t.skill))?.properties);
  if (!workflow) throw new Error(`no_start: no workflow here starts with an answer to ${t.skill}: name one in the app's tasks: block (start) or on the Stakwork link page`);
  const now = Date.now();
  const made = await create(ctx, START, { name: t.id, skill: t.skill, workflow, status: "starting", made_at: now });
  let start = await byName(ctx, START, t.id);
  if (!start) throw new Error(`stakwork/client: the start of ${t.id} was not made`);
  if (!made.made) {
    const s = start.properties;
    if (s.status === "started") return s.run_id ? { workflow: String(s.workflow), runId: String(s.run_id) } : undefined;
    // Another catch-up is starting it now.
    if (s.status === "starting" && now - Number(s.made_at) < STARTING_MS) return undefined;
    // One that failed or never finished: again, on the workflow named now.
    await edit(ctx, start.ref_id, { workflow, status: "starting", made_at: now }, ["why"]);
    start = (await byName(ctx, START, t.id))!;
  }
  try {
    const humanStart = ctx?.services?.humanStart;
    if (!humanStart?.start) throw new Error("start_unavailable: this server starts no work for an answer");
    const run = await humanStart.start({ workflow, task: t.skill, key: `stakwork:${t.id}` });
    const id = await askId(run.workflow, run.runId, run.path);
    const attachments = await files(run.runId);
    const where = { skill: t.skill, workflow: run.workflow, run_id: run.runId, path: run.path };
    const ask = await create(ctx, ASK, { name: id, made_at: now, ...where, ...answered(t, attachments) });
    if (!ask.made) await edit(ctx, ask.ref_id, answered(t, attachments), ["why"]);
    await edit(ctx, start.ref_id, { status: "started", run_id: run.runId });
    wake(ctx, run.workflow, run.runId);
    return { workflow: run.workflow, runId: run.runId };
  } catch (err) {
    await edit(ctx, start.ref_id, { status: "failed", why: whyOf(err) });
    throw err;
  }
}

// ── a task that ended without an answer ─────────────────────────────────

async function ended(ctx: any, t: Changed): Promise<void> {
  const ask = await askOf(ctx, t);
  if (!ask) return;
  const p = ask.properties;
  if (p.status === "accepted" || p.status === "ended") return;
  await edit(ctx, ask.ref_id, { task: t.id, status: "ended", why: t.why || `task_${t.status}: the task for ${t.skill} ended without an answer`, settled_at: Date.now() });
  wake(ctx, p.workflow, p.run_id);
}

// ── what a missed call or a link that was down left behind ──────────────

/** Cancels Stakwork has not heard of, hand-outs that never finished, checks
 *  that never started or whose verdict never reached Stakwork. */
async function retry(ctx: any): Promise<string[]> {
  const errors: string[] = [];
  const now = Date.now();
  for (const ask of await find(ctx, ASK, { status: "cancelling" }, { limit: 50 })) {
    if (!(await cancelAt(ctx, ask))) errors.push(`${ask.properties.skill}: ${ask.properties.why}`);
  }
  for (const ask of await find(ctx, ASK, { status: "handing" }, { limit: 50 })) {
    if (now - Number(ask.properties.made_at) >= HANDING_MS) wake(ctx, ask.properties.workflow, ask.properties.run_id);
  }
  for (const check of await find(ctx, CHECK, { status: "sending" }, { limit: 50 })) {
    try {
      await sendVerdict(ctx, check);
    } catch (err) {
      errors.push(`${check.properties.skill} (${check.properties.task}): ${whyOf(err)}`);
    }
  }
  return errors;
}

/** A check's verdict, to Stakwork's `review`: OK, or back to the worker
 *  with why. Recorded first (`sending`), so a link that is down loses
 *  nothing: the check-in sends it again. */
export async function sendVerdict(ctx: any, check: Node): Promise<void> {
  const p = check.properties;
  // A try of this box's own work: what the check said stays here.
  if (p.practice === true) return practiceVerdict(ctx, check);
  const ok = p.ok === true;
  const why = typeof p.why === "string" && p.why ? p.why : undefined;
  try {
    await stakwork(ctx, STAKWORK.review, { task: String(p.task), skill: String(p.skill), ...(p.by ? { worker: String(p.by) } : {}), verdict: ok ? "ok" : "rejected", ...(why ? { why } : {}) });
  } catch (err) {
    // Refused (it was marked on the page first, or the task ended): nothing
    // to send again. A link that is down stays `sending`.
    if (err instanceof Refused) await edit(ctx, check.ref_id, { status: "failed", why: `Stakwork did not take the check's verdict: ${whyOf(err)}` });
    throw err;
  }
  await edit(ctx, check.ref_id, { status: ok ? "ok" : "rejected" });
}
