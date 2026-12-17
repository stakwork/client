/**
 * PRACTICE: this box's admins try a work page of theirs here, as one of
 * Stakwork's workers would, and nothing of it reaches Stakwork.
 *
 * Nobody on this box is one of Stakwork's workers: they use the copy of the
 * page that Stakwork's box keeps, whose worker steps are Stakwork's own. So
 * the worker steps a page here calls (strut.yaml, `provides.worker`: next,
 * save, submit, skip, file, history, me, list) answer a try, always. No
 * withdraw: a try earns nothing.
 *
 * - The kinds of work are the ones this box's pages declare (their
 *   `tasks:` block, kept on each skill's node as the page was published,
 *   steps/declare.ts). A try is handed out as Stakwork hands a task out, in
 *   the kit's shape, marked `practice`. A page that is not published since
 *   this package's practice came in declares nothing yet: publish it again.
 * - Work saved as it goes (`keep: true`) and work a worker starts (`start`)
 *   are tried by asking for them by name, as on Stakwork's box. Work this
 *   box's workflows ask for has nothing to try here.
 * - Handed in, the answer is held to the declared shape and file rule. Then
 *   the kind's check here (named by its page) runs on it, as on a
 *   worker's answer (stakwork/client/check), and what it says stays here:
 *   OK accepts it, not OK sends it back with why. With no check it is
 *   accepted as it is handed in.
 * - Accepted, the workflow the work starts runs here as for a worker's
 *   answer, its `human` step answered with the try: its worker is
 *   `Practice` (PRACTICE_BY), never a person.
 *
 * Only this box's admins try (`ctx.app.admin`): a try runs their check on
 * their AI and their workflow on their graph.
 *
 * On a JOURNEY'S COPY of this box (strut plays a page's journeys there,
 * steps/journey-seed.ts) the journey's invited people try too, and work a
 * run asks for is a try as well: its `human` step makes one (askHere)
 * instead of handing the work to Stakwork, the people take it with `next`,
 * and its accepted answer goes on in that run, by `Practice`.
 *
 * A try is one node (StakworkClientPractice). Its id is the page's lease,
 * and its files are kept under it in the run files (`tasks/<id>/<name>`).
 * The Stakwork page lists tries beside Stakwork's tasks, marked Practice.
 */
import * as strut from "strut";
import { fileResult } from "strut";
import { ANSWER_MAX_BYTES, answerProblem, type AnswerSchema } from "./_answer-schema.js";
import { hash, wake } from "./_asks.js";
import { launchCheck, startFor } from "./_catch-up.js";
import { resolveFiles, type Saved } from "./_files.js";
import { ASK, CHECK, JOURNEY, PRACTICE, SKILL, byName, checkOf, create, edit, find, json, remove, startOf, type Node } from "./_graph.js";
import { whyOf } from "./_link.js";

/** The worker an answer that was a try is by: what its workflow is handed
 *  as `by`, where a worker's answer has their label. */
export const PRACTICE_BY = "Practice";

/** What a check says when it sends a try back without a reason. */
const SENT_BACK = "The check sent it back.";
/** A try of work handed in whole has this long, unless its page says (`leaseSeconds`). */
const LEASE_SECONDS = 600;
/** Work saved as it goes has no time limit. */
const NO_END = 8_640_000_000_000_000;
/** How long `next { wait }` holds an ask while nothing waits, at most; and how often it looks again. */
const WAIT_MAX_S = 25;
const WAIT_EVERY_MS = 3_000;
const EMPTY_ANSWER: AnswerSchema = { type: "object", properties: {} } as AnswerSchema;

const fromStrut = strut as unknown as {
  parseAttachments?: (raw: unknown, totalBytes?: number) => Array<{ name: string; mediaType: string; bytes: Uint8Array }>;
  MAX_ATTACHMENTS_TOTAL_BYTES?: number;
};
const TOTAL_BYTES_MAX = fromStrut.MAX_ATTACHMENTS_TOTAL_BYTES ?? 15 * 1024 * 1024;

// ── who tries, and what ─────────────────────────────────────────────────

/** The journey's copy this box is, or undefined on a box of its own. */
const journeyOf = (ctx: any): Promise<Node | undefined> => byName(ctx, JOURNEY, "copy");

/** Is this box a journey's throwaway copy? */
export const onCopy = async (ctx: any): Promise<boolean> => !!(await journeyOf(ctx));

/** May the caller try work here: one of this box's admins, or, on a
 *  journey's copy, one of the people the journey invited. */
async function mayTry(ctx: any): Promise<boolean> {
  const actor = typeof ctx?.actor === "string" ? ctx.actor : "";
  if (!actor) return false;
  if (ctx?.app?.admin === true) return true;
  const people = json((await journeyOf(ctx))?.properties.people);
  return Array.isArray(people) && people.includes(actor);
}

/** The person trying. A throw says who may. */
export async function practising(ctx: any): Promise<string> {
  const actor = typeof ctx?.actor === "string" ? ctx.actor : "";
  if (!actor) throw new Error("not_active: sign in to try this page");
  if (!(await mayTry(ctx))) throw new Error("not_active: only this box's admins try its work here");
  return actor;
}

/** A rule for the files an answer carries: how many, and of what types. */
export interface Rule {
  max: number;
  min: number;
  types: string[];
}

/** A kind of work as a page here declares it. */
export interface Kind {
  name: string;
  /** The page that declares it. */
  app?: string;
  title?: unknown;
  intro?: unknown;
  answer: AnswerSchema;
  attachments?: Rule;
  keep: boolean;
  /** The workflow an accepted answer starts here: work a worker starts. */
  start?: string;
  leaseSeconds: number;
}

/** A declared `attachments:` as the page is handed it, with Stakwork's
 *  defaults (one file, none needed, images and PDFs). */
function ruleOf(raw: unknown): Rule | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const whole = (v: unknown, or: number) => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : or);
  const types = Array.isArray(r.types) && r.types.length ? r.types.filter((t): t is string => typeof t === "string").map((t) => t.trim().toLowerCase()) : ["image/*", "application/pdf"];
  return { max: Math.max(1, whole(r.max, 1)), min: whole(r.min, 0), types };
}

function kindFrom(skill: Node): Kind | undefined {
  const d = json(skill.properties.declared_task);
  if (!d || typeof d !== "object" || Array.isArray(d)) return undefined;
  const start = startOf(skill.properties);
  const attachments = ruleOf(d.attachments);
  return {
    name: skill.name!,
    ...(skill.properties.declared_app ? { app: String(skill.properties.declared_app) } : {}),
    ...(d.title !== undefined ? { title: d.title } : {}),
    ...(d.intro !== undefined ? { intro: d.intro } : {}),
    answer: d.answer && typeof d.answer === "object" ? (d.answer as AnswerSchema) : EMPTY_ANSWER,
    ...(attachments ? { attachments } : {}),
    keep: d.keep === true,
    ...(start ? { start } : {}),
    leaseSeconds: Number.isFinite(d.leaseSeconds) && d.leaseSeconds > 0 ? Number(d.leaseSeconds) : LEASE_SECONDS,
  };
}

/** A kind of work a page here declares, by name. */
export async function kindOf(ctx: any, name: string): Promise<Kind | undefined> {
  const skill = await byName(ctx, SKILL, name);
  return skill ? kindFrom(skill) : undefined;
}

/** The kinds of work a page declares (all of them, with no page). */
export async function kindsOf(ctx: any, app?: string): Promise<Kind[]> {
  const skills = await find(ctx, SKILL, app ? { declared_app: app } : {}, { limit: 500 });
  return skills.map(kindFrom).filter((k): k is Kind => !!k);
}

// ── a try ───────────────────────────────────────────────────────────────

/** A file of a try, as it is kept: the page's shape and the start of its SHA-256. */
type Kept = Saved & { sha?: string };

const filesOf = (p: Node): Kept[] => (json(p.properties.attachments) as Kept[] | undefined) ?? [];
/** The files a run that asked names for the worker (a journey's copy). */
const showFilesOf = (p: Node): Saved[] => (json(p.properties.show_files) as Saved[] | undefined) ?? [];
/** Files as a page reads them. */
const shown = (files: readonly Kept[]): Saved[] => files.map(({ sha: _sha, ...f }) => f);

/** One of the person's tries, by its lease: theirs alone. */
export async function mine(ctx: any, lease: string, actor: string): Promise<Node> {
  const p = await byName(ctx, PRACTICE, lease);
  if (!p || p.properties.worker !== actor) throw new Error("no_lease: no work of yours here has this lease");
  return p;
}

/** Work handed in whole still in their hands: open, its time not out. */
const inHand = (p: Node, now: number) => p.properties.status === "open" && p.properties.kept !== true && Number(p.properties.expires_at) > now;
/** Work saved as it goes, taken and left empty. */
const empty = (p: Node) => {
  const answer = json(p.properties.answer);
  const said = answer !== undefined && answer !== null && !(typeof answer === "object" && !Array.isArray(answer) && !Object.keys(answer).length);
  return !filesOf(p).length && !said && p.properties.handed_at == null;
};

/** A try as the page is handed it: a task in the kit's shape (`WorkerTask`), marked practice and unpaid. */
export function handed(p: Node, kind: Kind): Record<string, unknown> {
  const q = p.properties;
  const files = filesOf(p);
  const sentBack = q.status !== "accepted" && q.why && q.handed_at != null;
  return {
    lease: p.name,
    type: q.skill,
    show: json(q.show) ?? null,
    files: showFilesOf(p).map((f) => f.name),
    expires: Number(q.expires_at ?? NO_END),
    answer: kind.answer,
    payMsat: 0,
    practice: true,
    ...(kind.attachments ? { attachments: kind.attachments } : {}),
    ...(q.kept === true ? { kept: true, saved: { answer: json(q.answer) ?? null, files: shown(files) } } : {}),
    ...(sentBack ? { sentBack: { why: String(q.why), answer: json(q.answer) ?? null, ...(files.length ? { attachments: shown(files) } : {}) } } : {}),
  };
}

/** Start a try of a kind of work, in the person's hands. */
async function begin(ctx: any, actor: string, kind: Kind, now: number): Promise<Node> {
  const name = `p${crypto.randomUUID().replace(/-/g, "")}`;
  await create(ctx, PRACTICE, {
    name,
    skill: kind.name,
    worker: actor,
    status: "open",
    ...(kind.keep ? { kept: true } : {}),
    show: "null",
    attachments: "[]",
    made_at: now,
    expires_at: kind.keep ? NO_END : now + kind.leaseSeconds * 1000,
  });
  const made = await byName(ctx, PRACTICE, name);
  if (!made) throw new Error(`stakwork/client: the try ${name} was not made`);
  return made;
}

/** A try sent back, in their hands again to fix: its files and answer as they were. */
async function reopen(ctx: any, p: Node, kind: Kind, now: number): Promise<Node> {
  const expires_at = kind.keep ? NO_END : now + kind.leaseSeconds * 1000;
  await edit(ctx, p.ref_id, { status: "open", expires_at });
  return { ...p, properties: { ...p.properties, status: "open", expires_at } };
}

/** One look for the try to hand the person, or `{ none: true }`. */
async function take(ctx: any, actor: string, cfg: { type?: string; lease?: string }): Promise<Record<string, unknown>> {
  const now = Date.now();
  // Work of theirs they name: that one, sent back or in their hands, or nothing.
  if (cfg.lease) {
    const p = await byName(ctx, PRACTICE, cfg.lease);
    if (!p || p.properties.worker !== actor) throw new Error("lease_closed: that work is not yours");
    const kind = await kindOf(ctx, p.properties.skill);
    if (!kind) return { none: true };
    if (p.properties.status === "returned") return handed(await reopen(ctx, p, kind, now), kind);
    if (p.properties.status === "open" && (p.properties.kept === true || inHand(p, now))) return handed(p, kind);
    return { none: true };
  }
  const own = await find(ctx, PRACTICE, { worker: actor }, { orderBy: "made_at", desc: true, limit: 200 });
  if (cfg.type) {
    const kind = await kindOf(ctx, cfg.type);
    if (!kind) throw new Error(`unknown_type: no page here declares ${cfg.type}: publish its page again`);
    const ofKind = own.filter((p) => p.properties.skill === kind.name);
    if (kind.keep) {
      // One taken and left empty is handed again, so a page opened twice starts one.
      const left = ofKind.find((p) => p.properties.status === "open" && p.properties.kept === true && empty(p));
      return handed(left ?? (await begin(ctx, actor, kind, now)), kind);
    }
    const back = ofKind.find((p) => p.properties.status === "returned" && p.properties.kept !== true);
    if (back) return handed(await reopen(ctx, back, kind, now), kind);
    const held = ofKind.find((p) => inHand(p, now));
    if (held) return handed(held, kind);
    // Work a worker starts: a new try. Work this box's workflows ask for: one a run asked, on a journey's copy.
    if (kind.start) return handed(await begin(ctx, actor, kind, now), kind);
    return takeAsked(ctx, actor, now, kind.name);
  }
  // Any kind: what was sent back, else what is in their hands.
  for (const p of own) {
    if (p.properties.kept === true) continue;
    const kind = await kindOf(ctx, p.properties.skill);
    if (!kind) continue;
    if (p.properties.status === "returned") return handed(await reopen(ctx, p, kind, now), kind);
    if (inHand(p, now)) return handed(p, kind);
  }
  return takeAsked(ctx, actor, now);
}

/** A try a run asked for (a journey's copy), the oldest nobody has: now the person's. */
async function takeAsked(ctx: any, actor: string, now: number, skill?: string): Promise<Record<string, unknown>> {
  return locked("asked", async () => {
    const asked = [
      ...(await find(ctx, PRACTICE, { status: "waiting", ...(skill ? { skill } : {}) }, { orderBy: "made_at", limit: 20 })),
      // One whose time ran out in someone's hands is free again.
      ...(await find(ctx, PRACTICE, { status: "open", ...(skill ? { skill } : {}) }, { orderBy: "made_at", limit: 50 })).filter((p) => p.properties.ask_id && Number(p.properties.expires_at) <= now),
    ];
    for (const p of asked) {
      const kind = (await kindOf(ctx, p.properties.skill)) ?? asIs(p.properties.skill);
      const expires_at = now + kind.leaseSeconds * 1000;
      await edit(ctx, p.ref_id, { worker: actor, status: "open", expires_at, attachments: "[]" }, ["answer"]);
      return handed({ ...p, properties: { ...p.properties, worker: actor, status: "open", expires_at, attachments: "[]", answer: undefined } }, kind);
    }
    return { none: true };
  });
}

/** Work a run asks for that no page here declares: taken as it is asked, any answer, no files. */
const asIs = (name: string): Kind => ({ name, answer: EMPTY_ANSWER, keep: false, leaseSeconds: LEASE_SECONDS });

/**
 * A run's `human` step on a journey's copy (steps/ask.ts): the work it asks
 * for is a try here, never handed to Stakwork. The run's files it names go
 * with it, by their base names, as Stakwork's hand-out keeps them.
 */
export async function askHere(ctx: any, ask: Node, cfg: { task: string; show?: unknown; files?: string[]; runId: string }): Promise<{ status: "open"; id: string }> {
  const name = `p${crypto.randomUUID().replace(/-/g, "")}`;
  const artifacts = artifactsOf(ctx);
  const show_files: Saved[] = [];
  const taken = new Set<string>();
  for (const path of cfg.files?.length ? await resolveFiles(ctx, cfg.runId, cfg.files) : []) {
    const bytes = (await artifacts.read(cfg.runId, path)) as Uint8Array;
    const file = freeName(path.split("/").pop() || path, taken);
    const kept = `show/${file}`;
    await artifacts.write(name, kept, bytes);
    show_files.push({ name: file, mediaType: (fileResult(file, bytes) as { mediaType: string }).mediaType, size: bytes.length, path: kept });
  }
  await create(ctx, PRACTICE, {
    name,
    skill: cfg.task,
    status: "waiting",
    show: JSON.stringify(cfg.show ?? null),
    attachments: "[]",
    show_files: JSON.stringify(show_files),
    ask_id: ask.name,
    made_at: Date.now(),
  });
  await edit(ctx, ask.ref_id, { task: name, status: "open" }, ["why"]);
  return { status: "open", id: ask.name! };
}

/** A run that asked on a journey's copy was cancelled: its try goes. True when the ask was a try. */
export async function cancelTry(ctx: any, ask: Node): Promise<boolean> {
  const p = ask.properties.task ? await byName(ctx, PRACTICE, String(ask.properties.task)) : undefined;
  if (!p || p.properties.ask_id !== ask.name) return false;
  await remove(ctx, p.ref_id);
  await edit(ctx, ask.ref_id, { status: "ended", why: "task_cancelled: the run that asked was cancelled", settled_at: Date.now() });
  return true;
}

/** `next`: the try to hand the person; with `wait`, an ask held while nothing waits. */
export async function next(ctx: any, cfg: { type?: string; lease?: string; from?: string; task?: string; wait?: number }): Promise<Record<string, unknown>> {
  const actor = await practising(ctx);
  // As Stakwork's `next` takes them: `from` (the kit's fix) and `task` name work of theirs.
  const lease = cfg.lease ?? cfg.from ?? cfg.task;
  const ask = { ...(cfg.type ? { type: cfg.type } : {}), ...(lease ? { lease } : {}) };
  const got = await take(ctx, actor, ask);
  if (!("none" in got) || !cfg.wait || lease) return got;
  const end = Date.now() + Math.min(cfg.wait, WAIT_MAX_S) * 1000;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, Math.min(WAIT_EVERY_MS, end - Date.now())));
    const again = await take(ctx, actor, ask);
    if (!("none" in again)) return again;
  }
  return got;
}

// ── files ───────────────────────────────────────────────────────────────

const takesType = (types: readonly string[], mediaType: string): boolean => types.some((t) => (t.endsWith("/*") ? mediaType.startsWith(t.slice(0, -1)) : t === mediaType));

/** Files sent with a call, read (inline or sent in parts first) and held to the kind's types. */
function sentFiles(kind: Kind, raw: unknown): Array<{ name: string; mediaType: string; bytes: Uint8Array }> {
  if (raw === undefined || raw === null || (Array.isArray(raw) && !raw.length)) return [];
  if (!kind.attachments) throw new Error(`bad_answer: ${kind.name} takes no files with an answer`);
  if (!fromStrut.parseAttachments) throw new Error("bad_request: this server's strut reads no files sent with a call");
  let read;
  try {
    read = fromStrut.parseAttachments(raw, TOTAL_BYTES_MAX);
  } catch (err) {
    throw new Error(`bad_answer: ${whyOf(err)}`);
  }
  const off = read.find((a) => !takesType(kind.attachments!.types, a.mediaType));
  if (off) throw new Error(`bad_answer: ${kind.name} takes ${kind.attachments.types.join(", ")}; ${off.name} is ${off.mediaType}`);
  return read;
}

async function shaOf(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

function artifactsOf(ctx: any): any {
  const artifacts = ctx?.services?.artifacts;
  if (!artifacts) throw new Error("task_files: this server keeps no run files");
  return artifacts;
}

/** A file's name as it is kept: no folders, and numbered when the name is taken. */
function freeName(name: string, taken: Set<string>): string {
  const safe = name.replace(/[/\\\u0000-\u001f]/g, "_").trim().slice(-120) || "file";
  const dot = safe.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, ""];
  let file = safe;
  for (let n = 2; taken.has(file); n++) file = `${stem}-${n}${ext}`;
  taken.add(file);
  return file;
}

/** Keep a try's new files under its id, as `tasks/<id>/<name>`: nothing is written over. */
async function keepFiles(ctx: any, p: Node, sent: ReadonlyArray<{ name: string; mediaType: string; bytes: Uint8Array; sha: string }>): Promise<Kept[]> {
  if (!sent.length) return [];
  const artifacts = artifactsOf(ctx);
  const dir = `tasks/${p.name}/`;
  const taken = new Set<string>(((await artifacts.list(p.name)) as string[]).filter((f) => f.startsWith(dir)).map((f) => f.slice(dir.length)));
  const out: Kept[] = [];
  for (const f of sent) {
    const path = `${dir}${freeName(f.name, taken)}`;
    await artifacts.write(p.name, path, f.bytes);
    out.push({ name: f.name, mediaType: f.mediaType, size: f.bytes.length, path, sha: f.sha });
  }
  return out;
}

/** A try's files copied into a run here: what its `human` step's output names. */
async function copyFiles(ctx: any, id: string, runId: string, files: readonly Kept[]): Promise<Saved[]> {
  const artifacts = artifactsOf(ctx);
  const out: Saved[] = [];
  for (const f of files) {
    const bytes = (await artifacts.read(id, f.path)) as Uint8Array;
    await artifacts.write(runId, f.path, bytes);
    out.push({ name: f.name, mediaType: f.mediaType, size: bytes.length, path: f.path });
  }
  return out;
}

/** Inside a check of a try: its files, copied into the check's run. */
export const copyPracticeFiles = (ctx: any, id: string, runId: string, files: readonly Saved[]): Promise<Saved[]> => copyFiles(ctx, id, runId, files);

/** One file of a try, for the page (`file`). */
export async function fileOf(ctx: any, lease: string, path: string): Promise<unknown> {
  const p = await mine(ctx, lease, await practising(ctx));
  // A file of the answer by its path; one the run that asked names, by its name.
  const at = filesOf(p).find((f) => f.path === path)?.path ?? showFilesOf(p).find((f) => f.name === path || f.path === path)?.path;
  if (!at) throw new Error(`no_file: ${JSON.stringify(path)} is not a file of this work`);
  return fileResult(path, await artifactsOf(ctx).read(p.name, at));
}

// ── saving, handing in, letting go ──────────────────────────────────────

/** One call at a time on a try: a page saves a page a second. */
const locks = new Map<string, Promise<unknown>>();
async function locked<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const before = locks.get(key) ?? Promise.resolve();
  const run = before.then(fn, fn);
  const tail = run.catch(() => undefined);
  locks.set(key, tail);
  try {
    return await run;
  } finally {
    if (locks.get(key) === tail) locks.delete(key);
  }
}

export interface SaveCall {
  lease: string;
  answer?: unknown;
  attachments?: unknown;
  at?: string;
  add?: Array<{ name: string; mediaType?: string; data?: string; upload?: string; at?: number }>;
  remove?: string[];
}

/** `save`: work saved as it goes, a few files and the answer so far at a time. */
export async function save(ctx: any, cfg: SaveCall): Promise<Record<string, unknown>> {
  const actor = await practising(ctx);
  return locked(cfg.lease, async () => {
    const p = await mine(ctx, cfg.lease, actor);
    if (p.properties.kept !== true) throw new Error("not_kept: this kind of work is handed in whole, with submit");
    if (p.properties.status !== "open") throw new Error("lease_closed: that work was handed in");
    const kind = await kindOf(ctx, p.properties.skill);
    if (!kind) throw new Error(`lease_closed: no page here declares ${p.properties.skill} now`);
    if (cfg.add?.length && cfg.attachments !== undefined) throw new Error("bad_request: send files as attachments or as add, not both");
    if (cfg.answer !== undefined && JSON.stringify(cfg.answer ?? null).length > ANSWER_MAX_BYTES) throw new Error("bad_answer: the answer is too large");
    const have = filesOf(p);
    // A file already taken out counts as taken out: a save sent again changes nothing more.
    const gone = (cfg.remove ?? []).filter((path) => have.some((a) => a.path === path));
    const kept = have.filter((a) => !gone.includes(a.path));
    const sent = sentFiles(kind, cfg.add?.length ? cfg.add.map(({ at: _at, ...f }) => f) : cfg.attachments);
    // A file it holds already (its name and bytes), or one sent twice in this save, is not added again.
    const shas = await Promise.all(sent.map((s) => shaOf(s.bytes)));
    const held = new Set(kept.map((a) => `${a.sha}\0${a.name}`));
    const fresh = sent
      .map((s, i) => ({ ...s, sha: shas[i]!, at: cfg.add?.[i]?.at }))
      .filter((x, i, all) => !held.has(`${x.sha}\0${x.name}`) && all.findIndex((y) => y.sha === x.sha && y.name === x.name) === i);
    if (fresh.length && !cfg.add?.length && cfg.at !== undefined && !have.some((a) => a.path === cfg.at)) throw new Error(`not_listed: ${JSON.stringify(cfg.at)} is not one of the files saved`);
    if (kind.attachments && kept.length + fresh.length > kind.attachments.max) throw new Error(`bad_answer: ${kind.name} takes at most ${kind.attachments.max} files`);
    const added = await keepFiles(ctx, p, fresh);
    let files: Kept[];
    if (cfg.add?.length) {
      files = [...kept];
      added.forEach((f, i) => {
        const at = fresh[i]!.at;
        files.splice(at === undefined ? files.length : Math.max(0, Math.min(files.length, Math.floor(at))), 0, f);
      });
    } else {
      const at = cfg.at !== undefined ? have.findIndex((a) => a.path === cfg.at) : -1;
      const i = at < 0 ? have.length : at;
      files = [...have.slice(0, i), ...added, ...have.slice(i)].filter((a) => !gone.includes(a.path));
    }
    await edit(ctx, p.ref_id, { attachments: JSON.stringify(files), ...(cfg.answer !== undefined ? { answer: JSON.stringify(cfg.answer) } : {}) });
    const answer = cfg.answer !== undefined ? cfg.answer : (json(p.properties.answer) ?? null);
    return { ok: true, answer, files: shown(files), saved: { answer, attachments: shown(files) } };
  });
}

/** The try in the person's hands that is handed in whole, newest first. */
async function heldBy(ctx: any, actor: string): Promise<Node | undefined> {
  const now = Date.now();
  return (await find(ctx, PRACTICE, { worker: actor, status: "open" }, { orderBy: "made_at", desc: true, limit: 50 })).find((p) => inHand(p, now));
}

/** `submit`: hand a try in. Its check here runs on it, or it is accepted now. */
export async function submit(ctx: any, cfg: { lease?: string; answer?: unknown; attachments?: unknown }): Promise<Record<string, unknown>> {
  const actor = await practising(ctx);
  const lease = cfg.lease ?? (await heldBy(ctx, actor))?.name;
  if (!lease) throw new Error("no_lease: you hold no work here");
  const { p, kind } = await locked(lease, async () => {
    const p = await mine(ctx, lease, actor);
    if (p.properties.status !== "open") throw new Error("lease_closed: that work was handed in");
    const kind = (await kindOf(ctx, p.properties.skill)) ?? (p.properties.ask_id ? asIs(p.properties.skill) : undefined);
    if (!kind) throw new Error(`lease_closed: no page here declares ${p.properties.skill} now`);
    const now = Date.now();
    const kept = p.properties.kept === true;
    if (!kept && Number(p.properties.expires_at) <= now) throw new Error("lease_expired: its time ran out");
    // Work saved as it goes is handed in with what is saved: the answer so far unless one is given now.
    const answer = kept && cfg.answer === undefined ? (json(p.properties.answer) ?? {}) : cfg.answer;
    const problem = answerProblem(kind.answer, answer);
    if (problem) throw new Error(`bad_answer: ${problem}`);
    let files = kept ? filesOf(p) : [];
    if (!kept) {
      const sent = sentFiles(kind, cfg.attachments);
      const shas = await Promise.all(sent.map((s) => shaOf(s.bytes)));
      files = await keepFiles(ctx, p, sent.map((s, i) => ({ ...s, sha: shas[i]! })));
    }
    const rule = kind.attachments;
    if (rule && files.length > rule.max) throw new Error(`bad_answer: ${kind.name} takes at most ${rule.max} files with an answer; this one has ${files.length}`);
    if (rule && files.length < rule.min) throw new Error(`bad_answer: ${kind.name} needs at least ${rule.min} ${rule.min === 1 ? "file" : "files"} with an answer; this one has ${files.length}`);
    const was = { status: "checking", answer: JSON.stringify(answer ?? null), attachments: JSON.stringify(files), handed_at: now };
    await edit(ctx, p.ref_id, was);
    return { p: { ...p, properties: { ...p.properties, ...was } }, kind };
  });
  return handedIn(ctx, p, kind);
}

/** A try just handed in: its check, else accepted. */
async function handedIn(ctx: any, p: Node, kind: Kind): Promise<Record<string, unknown>> {
  const workflow = checkOf((await byName(ctx, SKILL, kind.name))?.properties);
  if (!workflow) {
    await accept(ctx, p);
    return { ok: true };
  }
  const q = p.properties;
  const name = `c${await hash(`${p.name}\n${PRACTICE_BY}\n${q.handed_at}\n${kind.name}`)}`;
  const made = await create(ctx, CHECK, {
    name,
    task: p.name,
    skill: kind.name,
    by: PRACTICE_BY,
    workflow,
    status: "starting",
    show: q.show ?? "null",
    answer: q.answer ?? "null",
    attachments: JSON.stringify(shown(filesOf(p))),
    made_at: Date.now(),
    practice: true,
  });
  if (made.made) {
    try {
      await launchCheck(ctx, made.ref_id, name);
    } catch (err) {
      await sendBack(ctx, p.name!, `The check could not start: ${whyOf(err)}`);
      return { ok: true };
    }
  }
  return { ok: true, judging: true };
}

/** Accept a try: the workflow its work starts runs with it, by `Practice`. */
async function accept(ctx: any, p: Node): Promise<void> {
  const now = Date.now();
  await edit(ctx, p.ref_id, { status: "accepted", settled_at: now }, ["why"]);
  if (p.properties.ask_id) return answerAsk(ctx, p);
  const skill = await byName(ctx, SKILL, p.properties.skill);
  if (!startOf(skill?.properties)) return;
  const files = filesOf(p);
  try {
    const run = await startFor(
      ctx,
      { id: p.name!, skill: p.properties.skill, status: "settled", answer: json(p.properties.answer) ?? null, by: PRACTICE_BY, started: true },
      (runId) => copyFiles(ctx, p.name!, runId, files),
    );
    if (run) await edit(ctx, p.ref_id, { workflow: run.workflow, run_id: run.runId });
  } catch (err) {
    await edit(ctx, p.ref_id, { why: `Its workflow did not start: ${whyOf(err)}` });
  }
}

/** A try a run asked for, accepted: its files go into that run, and the run goes on with the answer. */
async function answerAsk(ctx: any, p: Node): Promise<void> {
  const ask = await byName(ctx, ASK, String(p.properties.ask_id));
  const q = ask?.properties;
  if (!ask || !q || q.status === "accepted" || q.status === "ended") return;
  try {
    const attachments = await copyFiles(ctx, p.name!, String(q.run_id), filesOf(p));
    await edit(ctx, ask.ref_id, { task: p.name, status: "accepted", answer: p.properties.answer ?? "null", by: PRACTICE_BY, attachments: JSON.stringify(attachments), settled_at: Date.now() }, ["why"]);
    await edit(ctx, p.ref_id, { workflow: q.workflow, run_id: q.run_id });
    wake(ctx, q.workflow, q.run_id);
  } catch (err) {
    await edit(ctx, p.ref_id, { why: `Its run did not go on: ${whyOf(err)}` });
  }
}

/** Send a try back to the person, with why. */
async function sendBack(ctx: any, id: string, why: string): Promise<void> {
  const p = await byName(ctx, PRACTICE, id);
  if (p && p.properties.status === "checking") await edit(ctx, p.ref_id, { status: "returned", why });
}

/** What a check said of a try (stakwork/client/said, by way of sendVerdict):
 *  OK accepts it; not OK sends it back with why. Nothing goes to Stakwork. */
export async function practiceVerdict(ctx: any, check: Node): Promise<void> {
  const c = check.properties;
  const ok = c.ok === true;
  // The verdict first: what the check said stands before the try moves on.
  await edit(ctx, check.ref_id, { status: ok ? "ok" : "rejected" });
  const p = await byName(ctx, PRACTICE, String(c.task));
  if (p?.properties.status === "checking") {
    if (ok) await accept(ctx, p);
    else await sendBack(ctx, p.name!, typeof c.why === "string" && c.why ? c.why : SENT_BACK);
  }
}

/** A check of a try that could not say: the try goes back, saying why, so the person sees it. */
export async function practiceUnchecked(ctx: any, check: Node, why: string): Promise<void> {
  if (check.properties.practice === true) await sendBack(ctx, String(check.properties.task), `The check could not say: ${why}`);
}

/** `skip`: let a try go, with its files. */
export async function skip(ctx: any, cfg: { lease?: string }): Promise<Record<string, unknown>> {
  const actor = await practising(ctx);
  const lease = cfg.lease ?? (await heldBy(ctx, actor))?.name;
  if (!lease) throw new Error("no_lease: you hold no work here");
  return locked(lease, async () => {
    const p = await mine(ctx, lease, actor);
    if (p.properties.status !== "open" && p.properties.status !== "returned") throw new Error("lease_closed: that work was handed in");
    const artifacts = ctx?.services?.artifacts;
    if (typeof artifacts?.remove === "function") for (const f of filesOf(p)) await artifacts.remove(p.name, f.path).catch(() => undefined);
    // A run asked for it: it waits for someone else.
    if (p.properties.ask_id) await edit(ctx, p.ref_id, { status: "waiting", attachments: "[]" }, ["worker", "answer", "why"]);
    else await remove(ctx, p.ref_id);
    return { ok: true };
  });
}

// ── what the page reads ─────────────────────────────────────────────────

/** A try as the page's history lists it (`WorkerHistoryItem`). */
function itemOf(p: Node, withFiles: boolean): Record<string, unknown> {
  const q = p.properties;
  const files = shown(filesOf(p));
  const at = Number(q.settled_at ?? q.handed_at ?? q.made_at);
  const review =
    q.status === "returned" ? { verdict: "rejected", why: String(q.why ?? SENT_BACK), at } : q.status === "accepted" ? { verdict: "ok", at } : undefined;
  // What its workflow made of it: the run it started, or why none did.
  const reply = q.status === "accepted" && (q.run_id || q.why) ? { show: q.run_id ? { workflow: q.workflow, runId: q.run_id } : { why: q.why }, at } : undefined;
  return {
    lease: p.name,
    type: q.skill,
    taken: Number(q.made_at),
    ...(q.handed_at != null ? { closed: Number(q.handed_at) } : {}),
    status: q.status === "open" ? "open" : "submitted",
    ...(review ? { review } : {}),
    ...(reply ? { reply } : {}),
    ...(q.kept === true
      ? { kept: { count: files.length, ...(files[0] ? { first: files[0] } : {}), ...(q.answer ? { answer: json(q.answer) } : {}), ...(withFiles ? { files } : {}) } }
      : {}),
  };
}

/** `history`: the person's tries, newest first; `kept`, those saved as they go; `lease`, that one with every file. */
export async function history(ctx: any, cfg: { lease?: string; kept?: boolean; all?: boolean; group?: string; groups?: boolean }): Promise<Record<string, unknown>> {
  const actor = await practising(ctx);
  if (cfg.group || cfg.groups) return { items: [], ...(cfg.groups ? { groups: [] } : {}) };
  if (cfg.lease) {
    const p = await byName(ctx, PRACTICE, cfg.lease);
    return { items: p && p.properties.worker === actor ? [itemOf(p, true)] : [] };
  }
  const now = Date.now();
  const page = !cfg.all && typeof ctx?.app?.name === "string" ? new Set((await kindsOf(ctx, ctx.app.name)).map((k) => k.name)) : undefined;
  const own = await find(ctx, PRACTICE, { worker: actor }, { orderBy: "made_at", desc: true, limit: 200 });
  const items = own
    .filter((p) => (cfg.kept ? p.properties.kept === true : true))
    // Work handed in whole whose time ran out is gone, as on Stakwork's box.
    .filter((p) => p.properties.kept === true || p.properties.status !== "open" || inHand(p, now))
    .filter((p) => !page?.size || page.has(p.properties.skill))
    .slice(0, 50)
    .map((p) => itemOf(p, false));
  return { items };
}

/** `me`: the person as a worker here: this page's kinds of work, unpaid. Anyone who may not try is `new`. */
export async function me(ctx: any): Promise<Record<string, unknown>> {
  const actor = typeof ctx?.actor === "string" ? ctx.actor : "";
  const balance = { totalMsat: 0, heldMsat: 0, withdrawableMsat: 0 };
  if (!(await mayTry(ctx))) return { actor, status: "new", types: [], balance };
  const kinds = await kindsOf(ctx, typeof ctx?.app?.name === "string" ? ctx.app.name : undefined);
  const own = await find(ctx, PRACTICE, { worker: actor }, { orderBy: "made_at", desc: true, limit: 200 });
  const now = Date.now();
  const holding = own.find((p) => inHand(p, now));
  return {
    actor,
    status: "active",
    completedTasks: own.filter((p) => p.properties.handed_at != null).length,
    types: kinds.map((k) => ({
      name: k.name,
      ...(k.title !== undefined ? { title: k.title } : {}),
      ...(k.intro !== undefined ? { intro: k.intro } : {}),
      app: k.app ?? "",
      payMsat: 0,
      qualifying: false,
    })),
    ...(holding ? { holding: { type: holding.properties.skill, expires: Number(holding.properties.expires_at), lease: holding.name } } : {}),
    balance,
  };
}

// ── on the Stakwork page: tries beside Stakwork's tasks ─────────────────

/** A try's status as the Stakwork page shows a task's state. */
const STATE_OF: Record<string, string> = { waiting: "open", open: "working", checking: "checking", returned: "returned", accepted: "accepted" };

/** A try as the Stakwork page shows a task (stakwork/client/tasks, task):
 *  marked `practice`, done by `Practice`, its answer and files one turn. A
 *  try waits for nobody's OK: its check, or none, decides it. */
export function asTask(p: Node): Record<string, unknown> {
  const q = p.properties;
  const state = STATE_OF[String(q.status)] ?? "working";
  const answer = json(q.answer);
  const attachments = shown(filesOf(p));
  const show = json(q.show);
  const done = state === "accepted";
  return {
    id: p.name,
    skill: q.skill,
    state,
    practice: true,
    ...(show != null ? { show } : {}),
    created: Number(q.made_at),
    ...(done && q.settled_at != null ? { settledAt: Number(q.settled_at) } : {}),
    ...(done ? { answer, attachments } : {}),
    by: PRACTICE_BY,
    // Accepted, and its workflow did not start: why.
    ...(done && q.why ? { why: String(q.why) } : {}),
    leases: [
      {
        id: p.name,
        worker: PRACTICE_BY,
        status: String(q.status),
        taken: Number(q.made_at),
        ...(q.handed_at != null ? { handed: Number(q.handed_at) } : {}),
        ...(answer !== undefined ? { answer } : {}),
        ...(attachments.length ? { attachments } : {}),
        ...(!done && q.why ? { why: String(q.why) } : {}),
      },
    ],
    ...(q.workflow && q.run_id ? { run: { workflow: String(q.workflow), runId: String(q.run_id) } } : {}),
  };
}

/** This box's tries, newest first, as the Stakwork page lists tasks: of
 *  one kind of work or all, older than `before`. */
export async function triesAsTasks(ctx: any, cfg: { skill?: string; before?: number; limit: number }): Promise<Array<Record<string, unknown>>> {
  const tries = await find(ctx, PRACTICE, cfg.skill ? { skill: cfg.skill } : {}, { orderBy: "made_at", desc: true, limit: 500 });
  return tries
    .filter((p) => cfg.before === undefined || Number(p.properties.made_at) < cfg.before)
    .slice(0, cfg.limit)
    .map(asTask);
}

/** A try by its id, if it is one. */
export const tryOf = (ctx: any, id: string): Promise<Node | undefined> => byName(ctx, PRACTICE, id);

/** One file of a try's answer, for the Stakwork page (`task-file`). */
export async function tryFile(ctx: any, p: Node, path: string): Promise<unknown> {
  const at = filesOf(p).find((f) => f.path === path)?.path;
  if (!at) throw new Error(`no_file: ${JSON.stringify(path)} is not a file of this try`);
  return fileResult(path, await artifactsOf(ctx).read(p.name, at));
}
