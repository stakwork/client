/**
 * stakwork/client between two boxes, linked as Stadeum links them
 * (stakwork/stakwork `customers.md`):
 *
 *   S, Stakwork's box: stakwork/stakwork installed (STAKWORK_DIR), with
 *     Acme as a customer, Acme's skills, and a worker, Ann.
 *   A, Acme's box: this package installed by Jo, Acme's admin there, with
 *     Acme's workflows: one that asks, the checks, and the one a scanned
 *     dissertation starts; and work pages of Acme's (`worker:
 *     stakwork/client`) whose work goes to S as they are published, each
 *     naming the workflows here its work uses.
 *
 * The link, both ways: S mints a person token for the apps alone for
 * `acme` (Acme's account on S), and A keeps it as its record for S
 * (`stakwork`); A mints one for `stakwork` (Stakwork's account on A), and S
 * keeps it as its record for A (`acme`). Neither box holds a peer key.
 *
 * Both boxes are in one process, so they share STRUT_API_KEY: a token
 * either mints would also verify on the other. Every token here is used
 * only on the box that minted it, so nothing leans on that.
 *
 *   STRUT_DIR=../strut STAKWORK_DIR=../stakwork node strut.mjs test
 */
import { after, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const STRUT = resolve(process.env["STRUT_DIR"] ?? "../strut");
const STAKWORK = resolve(process.env["STAKWORK_DIR"] ?? "../stakwork");
for (const k of ["GITHUB_TOKEN", "GH_TOKEN"]) delete process.env[k];
const KEY = "stakwork-client-key";
process.env["STRUT_API_KEY"] = KEY;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const from = async <T = any>(path: string): Promise<T> => (await import(pathToFileURL(join(STRUT, "src", path)).href)) as T;
const HERE = resolve(".");
const CLIENT = "stakwork/client";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64 = (text: string) => Buffer.from(text).toString("base64");
/** What a worker's page calls, by job (strut's kit, WORKER_JOBS), but `withdraw`: a work page of Acme's grants these under its `worker:`. */
const WORKER_JOBS = ["next", "save", "submit", "skip", "file", "history", "me", "list"];
/** A work page of Acme's, as an app.yaml: Stakwork's workers answer it, and `tasks` is its work. */
const workPage = (tasks: string) =>
  [
    "title: Acme scanner",
    "icon: camera",
    `worker: ${CLIENT}`,
    "permissions: [camera]",
    "grants:",
    "  workflows: []",
    "  steps:",
    ...WORKER_JOBS.map((job) => `    - ${CLIENT}/${job}`),
    "tasks:",
    tasks,
  ].join("\n");

/** A run's own files: what its `human` step names for the worker. */
const WRITE_FILES = `import { z, defineStep } from "strut";
export default defineStep({
  type: "write-files",
  input: z.object({ files: z.record(z.string(), z.string()) }),
  output: z.any(),
  async run(cfg, ctx) {
    for (const [path, text] of Object.entries(cfg.files)) await ctx.services.artifacts.write(ctx.runId, path, text);
    return { written: Object.keys(cfg.files) };
  },
});
`;
/** A model's stand-in for Acme's pet check: it opens each file it was
 *  handed, in its own run, and sends back a blurry photo. */
const LOOKS = `import { z, defineStep } from "strut";
export default defineStep({
  type: "looks",
  input: z.object({ answer: z.any(), attachments: z.array(z.any()) }),
  output: z.any(),
  async run(cfg, ctx) {
    for (const a of cfg.attachments) {
      const text = Buffer.from(await ctx.services.artifacts.read(ctx.runId, a.path)).toString();
      if (text.includes("blurry")) return { ok: false, why: "The photo is blurry: take it again" };
    }
    return cfg.answer?.same === true || cfg.answer?.same === false ? { ok: true } : { ok: false, why: "Say whether they are the same pet" };
  },
});
`;
/** A model's stand-in for Acme's title-page check: the first page must be the title page. */
const TITLE_PAGE = `import { z, defineStep } from "strut";
export default defineStep({
  type: "title-page",
  input: z.object({ attachments: z.array(z.any()) }),
  output: z.any(),
  async run(cfg, ctx) {
    const first = cfg.attachments[0];
    if (!first) return { ok: false, why: "No pages" };
    const text = Buffer.from(await ctx.services.artifacts.read(ctx.runId, first.path)).toString();
    return text.startsWith("Title:") ? { ok: true } : { ok: false, why: "Start with the title page" };
  },
});
`;

describe("stakwork/client: a customer's box and Stakwork's", () => {
  const roots: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Box = { strut: any; graph: any; url: string; name: string };
  const boxes: Record<"S" | "A", Box> = {} as Record<"S" | "A", Box>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let engine: any, runSingleStep: any, kit: any;
  const tokens = { acmeOnS: "", stakworkOnA: "" };

  const admin = { authorization: `Bearer ${KEY}`, "content-type": "application/json" };
  /** A request to a box with its deployment key, as `as` when given. */
  const req = async (box: Box, path: string, o: { method?: string; as?: string; body?: unknown } = {}) => {
    const res = await box.strut.app.request(path, {
      method: o.method ?? "GET",
      headers: { ...admin, ...(o.as ? { "x-strut-actor": o.as } : {}) },
      ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
    });
    const text = await res.text();
    return { status: res.status, text, json: () => JSON.parse(text) };
  };
  /** One step, as a page calls it: `who` signed in, `page` the app. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const step = async (box: Box, type: string, config: Record<string, unknown>, who: string, page?: { name: string; admin?: boolean }): Promise<any> => {
    const r = await runSingleStep(type, box.strut.getRegistry(), box.strut.services, {
      config,
      literalConfig: true,
      actor: who,
      principal: who,
      ...(page ? { app: { name: page.name, version: "v1", ...(page.admin ? { admin: true } : {}) } } : {}),
    });
    if (r.error) throw new Error(`${box.name} ${type}: ${r.error.message}`);
    return r.output;
  };
  /** Stakwork's staff, on its admin's page. */
  const staff = (type: string, config: Record<string, unknown>) => step(boxes.S, `stakwork/stakwork/${type}`, config, "ada", { name: "stakwork/stakwork/admin", admin: true });
  /** A worker on Stakwork's box, on the worker's page. */
  const worker = (who: string, type: string, config: Record<string, unknown>) => step(boxes.S, `stakwork/stakwork/${type}`, config, who);
  /** Jo, Acme's admin, on the Stakwork link page on their box. */
  const jo = (type: string, config: Record<string, unknown>) => step(boxes.A, `${CLIENT}/${type}`, config, "jo", { name: `${CLIENT}/link`, admin: true });
  /** A package's own nodes on a box. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nodes = async (box: Box, pkg: string, node_type: string, where: Record<string, unknown> = {}): Promise<any[]> =>
    (await runSingleStep("graph/find", box.strut.getRegistry(), box.strut.services, { config: { node_type, where, limit: 500 }, literalConfig: true, package: pkg })).output.nodes;
  const until = async <T>(read: () => Promise<T>, pred: (v: T) => boolean, what: string, ms = 15000): Promise<T> => {
    const deadline = Date.now() + ms;
    for (;;) {
      const v = await read();
      if (pred(v)) return v;
      if (Date.now() > deadline) throw new Error(`${what}: not within ${ms} ms (last: ${JSON.stringify(v)?.slice(0, 600)})`);
      await sleep(25);
    }
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const summary = (box: Box, workflow: string, runId: string): Promise<any> => box.strut.store.getRunSummary(workflow, runId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ended = (box: Box, workflow: string, runId: string, ms?: number): Promise<any> =>
    until(() => summary(box, workflow, runId), (s) => !!s && s.status !== "waiting" && s.status !== "running", `${box.name}: ${workflow}/${runId} ends`, ms);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const waiting = (box: Box, workflow: string, runId: string): Promise<any> => until(() => summary(box, workflow, runId), (s) => s?.status === "waiting", `${box.name}: ${workflow}/${runId} waits`);
  const launch = async (box: Box, workflow: string, input: Record<string, unknown> = {}, as?: string): Promise<string> => {
    const r = await req(box, `/workflows/${encodeURIComponent(workflow)}/run`, { method: "POST", as, body: { input } });
    assert.equal(r.status, 202, `${box.name}: ${r.text}`);
    return (r.json() as { runId: string }).runId;
  };
  /** Publish an app of the box's own from its app.yaml, as a person does: what strut's publish answers. */
  const publishApp = async (box: Box, name: string, yaml: string): Promise<{ ok: true; warnings?: string[] } | { ok: false; errors: string[] }> => {
    const dir = join(roots[0]!, `app-${box.name}-${name}-${Date.now()}`);
    await mkdir(join(dir, "src"), { recursive: true });
    await writeFile(join(dir, "app.yaml"), yaml);
    await writeFile(join(dir, "src", "App.tsx"), `export default function App() { return <main>${name}</main>; }\n`);
    return box.strut.apps.publish(dir, name, { surface: "person" });
  };
  const addStep = async (box: Box, name: string, code: string) => {
    const r = await req(box, "/steps", { method: "POST", body: { name, code } });
    assert.equal(r.status, 201, `${box.name}: ${r.text}`);
  };
  /** The task A handed out for a run, as S knows it (by its key). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const askOf = async (runId: string): Promise<any> =>
    until(async () => (await nodes(boxes.A, CLIENT, "StakworkClientAsk", { run_id: runId }))[0], (n) => !!n?.properties.task, `A's ask for ${runId} is handed out`);
  /** A's check-in, as its schedule runs it (as Jo, who installed the package). */
  const checkIn = async () => {
    const runId = await launch(boxes.A, `${CLIENT}/check-in`, {}, "jo");
    const done = await ended(boxes.A, `${CLIENT}/check-in`, runId);
    assert.equal(done.status, "success", JSON.stringify(done.error));
    return done.output;
  };
  /** Ann takes the next task of a skill, and hands in an answer with files. */
  const answers = async (who: string, got: { lease: string }, answer: unknown, files: Record<string, string>) =>
    worker(who, "submit", { lease: got.lease, answer, attachments: Object.entries(files).map(([name, text]) => ({ name, mediaType: "text/plain", data: b64(text) })) });

  before(async () => {
    const { testBackends } = await from("graph/test-util.ts");
    const { createStrut } = await from("createStrut.ts");
    const { FileRunStore } = await from("store.ts");
    const { kitForTests } = await from("test-util/app-kit.ts");
    const { GraphWorkspaceStore } = await from("graph/workspace-store.ts");
    ({ runSingleStep } = await from("run-step.ts"));
    engine = testBackends().find((b: { kind: string }) => b.kind === "ladybug");
    assert.equal(engine.skip, false, String(engine.skip));
    kit = await kitForTests();
    for (const name of ["S", "A"] as const) {
      const root = await mkdtemp(join(tmpdir(), `stakwork-client-${name}-`));
      roots.push(root);
      const graph = await engine.open();
      const strut = await createStrut({
        workspace: new GraphWorkspaceStore(graph, { materializeDir: join(root, "steps"), appsDir: join(root, "apps") }),
        dataDir: root,
        store: new FileRunStore(root),
        kit,
        enableMcp: true,
        // The boxes are on this machine: `connect` runs Stakwork's public workflow at a local address.
        remote: { local: true },
        serveUi: false,
        enableChat: false,
        scheduler: false,
        autoResume: false,
        wakeDelayMs: 0,
        concepts: { personal: false, claims: false },
        views: true,
        jamie: false,
        knowledge: false,
        earnings: false,
        job: false,
        orchestrator: false,
        builder: false,
        systemWorkflows: false,
        browserWorkflows: false,
        privacyWorkflows: false,
        mediaWorkflows: false,
        stt: false,
      });
      const url = `http://127.0.0.1:${await strut.listen(0, "127.0.0.1")}`;
      boxes[name] = { strut, graph, url, name };
    }
    const { S, A } = boxes;

    // S: Stakwork's package, Acme as a customer, and Acme's skills.
    const installed = await req(S, "/packages/install", { method: "POST", as: "ada", body: { ref: `file:${STAKWORK}` } });
    assert.equal(installed.status, 201, installed.text);
    await staff("save-customer", { id: "acme", company: "Acme" });
    await staff("save-skill", {
      name: "pet-match",
      owner: "acme",
      answer: { type: "object", properties: { same: { type: "boolean" } } },
      payOn: "ok",
      attachments: { max: 2, types: ["text/plain"] },
    });
    await staff("save-skill", {
      name: "scan-dissertation",
      owner: "acme",
      workersStart: true,
      answer: { type: "object", properties: { title: { type: "string" } } },
      payOn: "ok",
      attachments: { max: 5, types: ["text/plain"] },
    });

    // A: this package, installed by Jo, Acme's admin, who owns its workflows.
    const client = await req(A, "/packages/install", { method: "POST", as: "jo", body: { ref: `file:${HERE}` } });
    assert.equal(client.status, 201, client.text);
    for (const [name, code] of [["write-files", WRITE_FILES], ["looks", LOOKS], ["title-page", TITLE_PAGE]] as const) await addStep(A, name, code);
    await A.strut.workspace.publishWorkflow("asks-pets", "v1", {
      steps: [
        { id: "photos", type: "write-files", config: { files: { "photos/lost.txt": "{{ input.lost }}, a brown dog" } } },
        { id: "ask", type: "human", config: { task: "{{ input.skill }}", show: { lost: "{{ input.lost }}" }, files: ["photos/*.txt"] } },
        { id: "done", type: "pack", config: { same: "{{ ask.answer.same }}", by: "{{ ask.by }}", files: "{{ ask.attachments }}" } },
      ],
    });
    await A.strut.workspace.setWorkflowOwner("asks-pets", "jo");
    await A.strut.workspace.publishWorkflow("pet-check", "v1", {
      steps: [
        { id: "files", type: `${CLIENT}/answer-files`, config: { first: 5 } },
        { id: "said", type: "looks", config: { answer: "{{ input.answer }}", attachments: "{{ files.attachments }}" } },
      ],
    });
    await A.strut.workspace.publishWorkflow("scan-check", "v1", {
      steps: [
        { id: "files", type: `${CLIENT}/answer-files`, config: { first: 1 } },
        { id: "said", type: "title-page", config: { attachments: "{{ files.attachments }}" } },
      ],
    });
    await A.strut.workspace.publishWorkflow("scan-flow", "v1", {
      steps: [
        { id: "scan", type: "human", config: { task: "scan-dissertation" } },
        { id: "done", type: "pack", config: { title: "{{ scan.answer.title }}", by: "{{ scan.by }}", pages: "{{ scan.attachments }}" } },
      ],
    });
    await A.strut.workspace.setWorkflowOwner("scan-flow", "jo");

    // The link, both ways, with person tokens for the apps alone.
    const mint = async (box: Box, actor: string) => {
      const r = await req(box, "/peers/tokens", { method: "POST", body: { actor, apps: true } });
      assert.equal(r.status, 200, r.text);
      assert.equal((r.json() as { apps?: true }).apps, true);
      return (r.json() as { token: string }).token;
    };
    tokens.acmeOnS = await mint(S, "acme");
    tokens.stakworkOnA = await mint(A, "stakwork");
    assert.equal((await req(A, "/peers/stakwork", { method: "PUT", body: { baseUrl: S.url, token: tokens.acmeOnS, label: "Stakwork" } })).status, 200);
    assert.equal((await req(S, "/peers/acme", { method: "PUT", body: { baseUrl: A.url, token: tokens.stakworkOnA, label: "Acme" } })).status, 200);
  });

  after(async () => {
    for (const box of Object.values(boxes)) {
      await box.strut?.close?.().catch(() => {});
      if (box.graph) await engine.close(box.graph).catch(() => {});
    }
    for (const root of roots) await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it("the page: the link works; a work page names each skill's check and start, kept here and never told to Stakwork", async () => {
    const { A } = boxes;
    const before = await jo("status", {});
    assert.equal(before.link.ok, true, JSON.stringify(before.link));
    assert.deepEqual(
      before.skills.map((s: { name: string; workersStart: boolean }) => [s.name, s.workersStart]),
      [
        ["pet-match", false],
        ["scan-dissertation", true],
      ],
    );
    /** Each skill's workflows as Acme's box keeps them: its check, and what an answer starts. */
    const kept = async () =>
      Object.fromEntries(
        (await nodes(A, CLIENT, "StakworkClientSkill", {}))
          .filter((n) => n.name === "pet-match" || n.name === "scan-dissertation")
          .map((n) => [n.name, [n.properties.declared_check ?? null, n.properties.declared_start ?? null]]),
      );
    // A check that is not a workflow's name fails the publish, saying so.
    const bad = await publishApp(A, "acme-pets", workPage("  pet-match:\n    check: [pet-check]"));
    assert.equal(bad.ok, false);
    assert.match(bad.ok ? "" : bad.errors.join("\n"), /pet-match\.check: the name of a workflow/);
    // Stakwork's box refuses an app that says how its work is checked: the publish goes through, so it was never told.
    const published = await publishApp(A, "acme-pets", workPage("  pet-match:\n    check: pet-check\n  scan-dissertation:\n    check: scan-check\n    start: scan-flow"));
    assert.ok(published.ok, published.ok ? "" : published.errors.join("\n"));
    assert.deepEqual(await kept(), { "pet-match": ["pet-check", null], "scan-dissertation": ["scan-check", "scan-flow"] });
    // Left out, a check stays as the page named it before; null takes it off.
    assert.ok((await publishApp(A, "acme-pets", workPage("  pet-match: {}\n  scan-dissertation: {}"))).ok);
    assert.deepEqual(await kept(), { "pet-match": ["pet-check", null], "scan-dissertation": ["scan-check", "scan-flow"] });
    assert.ok((await publishApp(A, "acme-pets", workPage("  pet-match:\n    check: null"))).ok);
    assert.deepEqual((await kept())["pet-match"], [null, null]);
    assert.ok((await publishApp(A, "acme-pets", workPage("  pet-match:\n    check: pet-check"))).ok);
    assert.deepEqual((await kept())["pet-match"], ["pet-check", null]);
    // A member of Acme's box who is not its admin is refused, and so is Stakwork's account.
    await assert.rejects(step(boxes.A, `${CLIENT}/status`, {}, "kim", { name: `${CLIENT}/link` }), /admin_only/);
    await assert.rejects(step(boxes.A, `${CLIENT}/changed`, {}, "kim", { name: `${CLIENT}/link` }), /not_stakwork/);
  });

  it("a run asks, a worker answers, the check sends it back once and then says OK, and the run goes on with the answer and its files", async () => {
    const { S, A } = boxes;
    const runId = await launch(A, "asks-pets", { skill: "pet-match", lost: "Rex" }, "jo");
    await waiting(A, "asks-pets", runId);
    const ask = await askOf(runId);

    // Ann takes it on Stakwork's box: what the run showed, and its photo, came with it.
    const got = await worker("ann", "next", { type: "pet-match" });
    assert.ok(got.lease, JSON.stringify(got));
    assert.deepEqual(got.show, { lost: "Rex" });
    assert.deepEqual(got.files, ["lost.txt"]);
    await answers("ann", got, { same: true }, { "photo.txt": "a blurry photo" });

    // Acme's check sends it back.
    const sentBack = await until(() => nodes(A, CLIENT, "StakworkClientCheck", { task: ask.properties.task }), (cs) => cs.some((c) => c.properties.status === "rejected"), "the check sends it back");
    assert.equal(sentBack.find((c) => c.properties.status === "rejected").properties.why, "The photo is blurry: take it again");
    assert.equal((await summary(A, "asks-pets", runId)).status, "waiting");

    // Ann fixes it; the check says OK; the run goes on.
    const fix = await until(() => worker("ann", "next", { lease: got.lease }), (n) => !!n?.lease, "the answer is back with Ann");
    await answers("ann", fix, { same: true }, { "photo.txt": "a sharp photo" });
    const done = await ended(A, "asks-pets", runId);
    assert.equal(done.status, "success", JSON.stringify(done.error));
    assert.equal(done.output.same, true);
    assert.match(done.output.by, /^Worker /);
    assert.doesNotMatch(done.output.by, /ann/);
    assert.equal(done.output.files.length, 1);
    const file = done.output.files[0];
    assert.equal(file.name, "photo.txt");
    // Kept as Stakwork's own package keeps an answer's file in a run: tasks/<task>/…
    assert.ok(file.path.startsWith(`tasks/${ask.properties.task}/`) && file.path.split("tasks/").length === 2, file.path);
    assert.equal(Buffer.from(await A.strut.services.artifacts.read(runId, file.path)).toString(), "a sharp photo");
    const checks = await nodes(A, CLIENT, "StakworkClientCheck", { task: ask.properties.task });
    assert.deepEqual(checks.map((c) => c.properties.status).sort(), ["ok", "rejected"]);
    void S;
  });

  it("the dissertation scanner: a worker starts, hands in, the check says OK, and Acme's workflow starts with the pages", async () => {
    const { A } = boxes;
    const got = await worker("ann", "next", { type: "scan-dissertation" });
    assert.ok(got.lease, JSON.stringify(got));
    await answers("ann", got, { title: "On Lost Pets" }, { "p1.txt": "Title: On Lost Pets", "p2.txt": "Chapter 1" });
    // The answer starts scan-flow on Acme's box, as its owner, and its first step is answered at once.
    const start = await until(async () => (await nodes(A, CLIENT, "StakworkClientStart", {}))[0], (s) => s?.properties.status === "started", "Acme's workflow starts");
    const done = await ended(A, "scan-flow", start.properties.run_id);
    assert.equal(done.status, "success", JSON.stringify(done.error));
    assert.equal(done.actor, "jo");
    assert.equal(done.output.title, "On Lost Pets");
    assert.match(done.output.by, /^Worker /);
    assert.deepEqual(done.output.pages.map((p: { name: string }) => p.name), ["p1.txt", "p2.txt"]);
    assert.equal(Buffer.from(await A.strut.services.artifacts.read(start.properties.run_id, done.output.pages[1].path)).toString(), "Chapter 1");
    // Its check ran once, on Acme's box, and said OK.
    const checks = await nodes(A, CLIENT, "StakworkClientCheck", { task: start.name });
    assert.deepEqual(checks.map((c) => c.properties.status), ["ok"]);
  });

  it("Acme's box is down when a worker hands in: its check-in catches up", async () => {
    const { S, A } = boxes;
    const runId = await launch(A, "asks-pets", { skill: "pet-match", lost: "Tom" }, "jo");
    await waiting(A, "asks-pets", runId);
    const ask = await askOf(runId);
    // Stakwork's box cannot reach Acme's.
    assert.equal((await req(S, "/peers/acme", { method: "PUT", body: { baseUrl: "http://127.0.0.1:9", token: tokens.stakworkOnA, label: "Acme" } })).status, 200);
    try {
      const got = await worker("ann", "next", { type: "pet-match" });
      assert.ok(got.lease, JSON.stringify(got));
      await answers("ann", got, { same: false }, { "photo.txt": "a sharp photo of another dog" });
      await sleep(300);
      assert.deepEqual(await nodes(A, CLIENT, "StakworkClientCheck", { task: ask.properties.task }), [], "nothing reached Acme's box");
      // The check-in finds the answer waiting, and the check says OK.
      await checkIn();
      await until(() => nodes(A, CLIENT, "StakworkClientCheck", { task: ask.properties.task }), (cs) => cs[0]?.properties.status === "ok", "the check says OK");
      assert.equal((await summary(A, "asks-pets", runId)).status, "waiting");
      // The next check-in finds it accepted, and the run goes on.
      await checkIn();
      const done = await ended(A, "asks-pets", runId);
      assert.equal(done.status, "success", JSON.stringify(done.error));
      assert.equal(done.output.same, false);
    } finally {
      assert.equal((await req(S, "/peers/acme", { method: "PUT", body: { baseUrl: A.url, token: tokens.stakworkOnA, label: "Acme" } })).status, 200);
    }
  });

  it("a run that is cancelled cancels its task on Stakwork's box", async () => {
    const { A } = boxes;
    const runId = await launch(A, "asks-pets", { skill: "pet-match", lost: "Bo" }, "jo");
    await waiting(A, "asks-pets", runId);
    const ask = await askOf(runId);
    const r = await req(A, `/workflows/asks-pets/runs/${runId}/cancel`, { method: "POST", as: "jo", body: {} });
    assert.equal(r.status, 202, r.text);
    await until(async () => (await nodes(A, CLIENT, "StakworkClientAsk", { name: ask.name }))[0]?.properties.status, (s) => s === "ended", "A's ask ends");
    const task = await until(async () => (await nodes(boxes.S, "stakwork/stakwork", "StakworkTask", { name: ask.properties.task }))[0], (t) => t?.properties.status === "cancelled", "Stakwork's task is cancelled");
    assert.equal(task.properties.status, "cancelled");
    // Nobody is handed it.
    assert.equal((await worker("ann", "next", { type: "pet-match" })).lease, undefined);
  });

  it("a skill that is not Acme's on Stakwork's box fails the step, saying why", async () => {
    const { A } = boxes;
    await staff("save-skill", { name: "house-skill", answer: { type: "object", properties: { ok: { type: "boolean" } } } });
    for (const [skill, why] of [
      ["house-skill", /not_yours/],
      ["no-such-skill", /unknown_skill/],
    ] as const) {
      const runId = await launch(A, "asks-pets", { skill, lost: "Max" }, "jo");
      const done = await ended(A, "asks-pets", runId);
      assert.notEqual(done.status, "success");
      assert.match(JSON.stringify(done.error), why);
    }
  });

  it("a work page of Acme's declares its work as it is published: Acme's on Stakwork's box, switched off, and its page in Stakwork's public view; a refusal there fails the publish", async () => {
    const { A, S } = boxes;
    const published = await publishApp(
      A,
      "acme-scanner",
      workPage("  scan-pages:\n    title: Scan the pages\n    answer: { type: object, properties: { title: { type: string } } }\n    attachments: { max: 5, types: [text/plain] }\n    start: pages-flow"),
    );
    assert.ok(published.ok, published.ok ? "" : published.errors.join("\n"));
    // The page grants the worker steps under its `worker:`, which run on Stakwork's box: strut here neither refuses nor warns of them.
    const warned = (published.warnings ?? []).filter((w) => WORKER_JOBS.some((job) => w.includes(`${CLIENT}/${job}`)) || w.startsWith("grants"));
    assert.deepEqual(warned, [], (published.warnings ?? []).join("\n"));
    const made = (await staff("skills", {})).skills.find((k: { name: string }) => k.name === "scan-pages");
    assert.deepEqual(
      [made.title, made.enabled, made.open, made.paySats, made.owner, made.workersStart, made.app],
      ["Scan the pages", false, false, 0, "acme", true, { name: "acme-scanner", title: "Acme scanner", peer: "acme" }],
    );
    // Stakwork's box will serve its workers the page: its public view names it, by Acme's id, with nobody editing it there.
    const view = (await (await S.strut.app.request("http://stakwork.test/public-view", { headers: admin })).json()) as { surface: { apps: Array<{ name: string; peer?: string }> } };
    assert.deepEqual(view.surface.apps.filter((a) => a.peer), [
      { name: "acme/acme-pets", peer: "acme" },
      { name: "acme/acme-scanner", peer: "acme" },
    ]);
    // Acme's page lists it, off, as work a worker starts; Acme's box keeps the workflow the app names.
    const listed = (await jo("status", {})).skills.find((s: { name: string }) => s.name === "scan-pages");
    assert.deepEqual([listed.on, listed.workersStart], [false, true]);
    assert.equal((await nodes(A, CLIENT, "StakworkClientSkill", { name: "scan-pages" }))[0]?.properties.declared_start, "pages-flow");
    // Published again as it is: nothing new.
    const again = await publishApp(A, "acme-scanner", workPage("  scan-pages:\n    title: Scan the pages\n    start: pages-flow"));
    assert.ok(again.ok, again.ok ? "" : again.errors.join("\n"));
    // Refused there, refused here, and nothing is written: the house's work, and what Stakwork's staff decide.
    await staff("save-skill", { name: "house-pages", answer: { type: "object", properties: {} } });
    const house = await publishApp(A, "acme-taker", workPage("  house-pages:\n    title: Mine now"));
    assert.equal(house.ok, false);
    assert.match(house.ok ? "" : house.errors.join("\n"), /house-pages: not_yours/);
    assert.equal((await staff("skills", {})).skills.find((k: { name: string }) => k.name === "house-pages").title, undefined);
    const paid = await publishApp(A, "acme-scanner", workPage("  scan-pages:\n    paySats: 500"));
    assert.equal(paid.ok, false);
    assert.match(paid.ok ? "" : paid.errors.join("\n"), /paySats/);
    assert.equal((await staff("skills", {})).skills.find((k: { name: string }) => k.name === "scan-pages").paySats, 0);
  });

  it("work the page declared with start: once Stakwork's staff switch it on, a worker's answer starts that workflow here", async () => {
    const { A } = boxes;
    await A.strut.workspace.publishWorkflow("pages-flow", "v1", {
      steps: [
        { id: "scan", type: "human", config: { task: "scan-pages" } },
        { id: "done", type: "pack", config: { title: "{{ scan.answer.title }}", pages: "{{ scan.attachments }}" } },
      ],
    });
    await A.strut.workspace.setWorkflowOwner("pages-flow", "jo");
    await staff("save-skill", { name: "scan-pages", enabled: true, open: true });
    assert.equal((await jo("status", {})).skills.find((s: { name: string }) => s.name === "scan-pages").on, true);
    const got = await worker("bea", "next", { type: "scan-pages" });
    assert.ok(got.lease, JSON.stringify(got));
    await answers("bea", got, { title: "On Maps" }, { "p1.txt": "Title: On Maps" });
    const start = await until(
      async () => (await nodes(A, CLIENT, "StakworkClientStart", { workflow: "pages-flow" }))[0],
      (s) => s?.properties.status === "started",
      "the workflow the app names starts",
    );
    assert.equal(start.properties.skill, "scan-pages");
    const done = await ended(A, "pages-flow", start.properties.run_id);
    assert.equal(done.status, "success", JSON.stringify(done.error));
    assert.equal(done.actor, "jo");
    assert.equal(done.output.title, "On Maps");
    assert.deepEqual(done.output.pages.map((p: { name: string }) => p.name), ["p1.txt"]);
  });

  it("the page shows Acme's work at Stakwork, its tasks and what it cost, and Jo accepts an answer that waits for Acme's OK", async () => {
    const { A } = boxes;
    // Work at Stakwork with no check here: an answer waits for Jo.
    await staff("save-skill", { name: "pet-ok", owner: "acme", title: "Same pet, by hand", answer: { type: "object", properties: { same: { type: "boolean" } } }, payOn: "ok", paySats: 3, attachments: { max: 2, types: ["text/plain", "image/*"] } });
    const runId = await launch(A, "asks-pets", { skill: "pet-ok", lost: "Max" }, "jo");
    await waiting(A, "asks-pets", runId);
    const ask = await askOf(runId);
    const id = ask.properties.task as string;

    // Tasks: theirs, newest first, where each stands, and the run here it belongs to.
    const listed = (await jo("tasks", { skill: "pet-ok" })).tasks;
    assert.deepEqual(listed.map((t: { id: string; state: string; run?: unknown }) => [t.id, t.state, t.run]), [[id, "open", { workflow: "asks-pets", runId }]]);
    const got = await worker("bea", "next", { type: "pet-ok" });
    // A note and a photo, a page-sized picture: 1200 × 1600.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sharp = createRequire(join(STRUT, "package.json"))("sharp") as any;
    const photo: Buffer = await sharp({ create: { width: 1200, height: 1600, channels: 3, background: "#d8cbb0" } }).jpeg().toBuffer();
    await worker("bea", "submit", {
      lease: got.lease,
      answer: { same: true },
      attachments: [
        { name: "photo.txt", mediaType: "text/plain", data: b64("Max, sitting") },
        { name: "max.jpg", mediaType: "image/jpeg", data: photo.toString("base64") },
      ],
    });

    // Work: on, what it pays, and one task waiting for Jo's OK.
    const work = (await jo("status", {})).skills.find((s: { name: string }) => s.name === "pet-ok");
    assert.deepEqual([work.on, work.paySats, work.payPer, work.tasks], [true, 3, undefined, { open: 0, working: 0, checking: 1 }]);

    // One task: the worker by label, its page, and nothing said yet by a check here.
    const one = await jo("task", { id });
    assert.equal(one.task.state, "checking");
    assert.deepEqual(one.run, { workflow: "asks-pets", runId });
    assert.deepEqual(one.checks, []);
    const lease = one.task.leases.find((l: { status: string }) => l.status === "judging");
    assert.match(lease.worker, /^Worker [0-9a-f]{6}$/);
    assert.equal(lease.checking, "pet-ok");
    assert.doesNotMatch(JSON.stringify(one), /bea/);
    assert.equal((await jo("task-file", { task: id, path: lease.attachments[0].path })).text, "Max, sitting");
    // A picture's small copy, read through the link, for a page's thumbnails; the whole picture to look at.
    const small = await jo("task-file", { task: id, path: lease.attachments[1].path, small: true });
    assert.equal(small.small, true, JSON.stringify(small).slice(0, 200));
    const shape = await sharp(Buffer.from(small.base64, "base64")).metadata();
    assert.ok(Math.max(shape.width, shape.height) <= 360 && shape.height > shape.width, JSON.stringify([shape.width, shape.height]));
    const whole = await jo("task-file", { task: id, path: lease.attachments[1].path });
    assert.equal(Buffer.from(whole.base64, "base64").length, photo.length);
    // A file with no small copy is read whole.
    assert.equal((await jo("task-file", { task: id, path: lease.attachments[0].path, small: true })).text, "Max, sitting");

    // Jo decides: a send-back needs a reason; Accept, and the run goes on.
    await assert.rejects(jo("review", { task: id, skill: "pet-ok", worker: lease.worker, verdict: "rejected" }), /bad_request: why/);
    assert.equal((await jo("review", { task: id, skill: "pet-ok", worker: lease.worker, verdict: "ok" })).verdict, "accepted");
    const done = await ended(A, "asks-pets", runId);
    assert.equal(done.status, "success", JSON.stringify(done.error));
    assert.equal((await jo("tasks", { skill: "pet-ok" })).tasks[0].state, "accepted");

    // Spent: this month, what the answer paid the worker.
    const spent = await jo("spent", {});
    assert.equal(spent.months[0].month, new Date().toISOString().slice(0, 7));
    assert.deepEqual(spent.months[0].skills.find((k: { skill: string }) => k.skill === "pet-ok"), { skill: "pet-ok", msat: 3000, answers: 1 });

    // Acme's admins alone.
    for (const type of ["tasks", "task", "task-file", "review", "spent"]) {
      await assert.rejects(step(A, `${CLIENT}/${type}`, { id, task: id, path: "x", skill: "pet-ok", verdict: "ok" }, "kim", { name: `${CLIENT}/link` }), /admin_only/, type);
    }
  });

  it("Jo switches Acme's work off and on and sets what it pays, on the page; Stakwork keeps it, and who may take it stays Stakwork's", async () => {
    type K = { name: string; enabled: boolean; open: boolean; paySats: number };
    const atStakwork = async () => (await staff("skills", {})).skills.find((k: K) => k.name === "pet-match") as K;
    const was = await atStakwork();
    const set = await jo("set-work", { name: "pet-match", enabled: false, paySats: 9 });
    assert.deepEqual([set.enabled, set.paySats], [false, 9]);
    const work = (await jo("status", {})).skills.find((s: { name: string }) => s.name === "pet-match");
    assert.deepEqual([work.on, work.paySats], [false, 9]);
    const there = await atStakwork();
    assert.deepEqual([there.enabled, there.paySats, there.open], [false, 9, was.open]);
    // The house's work is not Acme's to set; a member of Acme's box who is not its admin sets nothing.
    await assert.rejects(jo("set-work", { name: "house-skill", enabled: true }), /not_yours/);
    await assert.rejects(step(boxes.A, `${CLIENT}/set-work`, { name: "pet-match", enabled: true }, "kim", { name: `${CLIENT}/link` }), /admin_only/);
    // Back on, at what it paid before.
    await jo("set-work", { name: "pet-match", enabled: was.enabled, paySats: was.paySats });
    assert.deepEqual([(await atStakwork()).enabled, (await atStakwork()).paySats], [was.enabled, was.paySats]);
  });

  it("the page shows each work page as Stakwork's box serves it: the copy its workers get, their calls and failures by step there, and its warnings", async () => {
    const { A, S } = boxes;
    const { keySignIn, publicAppToken, stepCall } = await from("test-util/public-door.ts");
    const onS = (path: string, init: RequestInit = {}) => S.strut.app.request(`http://stakwork.test${path}`, init);
    type Page = { app: string; skills: string[]; copy?: { name: string; version: string; copiedAt: number }; usage?: { day: { calls: number; errors: number }; types: Array<{ type: string; calls: number; errors: number }>; warnings: unknown[] }; here?: { version: string; publishedAt?: number } };
    const scanner = async (): Promise<Page> => (await jo("work-pages", {})).pages.find((p: Page) => p.app === "acme-scanner");

    // Declared, not served yet: no copy on Stakwork's box.
    const before = await scanner();
    assert.ok(before.skills.includes("scan-pages"), JSON.stringify(before));
    assert.deepEqual([before.copy, before.usage], [undefined, undefined]);
    assert.match(before.here?.version ?? "", /^v\d+$/);

    // Stakwork serves it: its public view names Acme's page since Acme published it, and a worker opening it makes the copy.
    const { surface } = (await (await onS("/public-view", { headers: admin })).json()) as { surface: Record<string, unknown> & { apps: Array<{ name: string; peer?: string }> } };
    assert.ok(surface.apps.some((a) => a.name === "acme/acme-scanner" && a.peer === "acme"), JSON.stringify(surface.apps));
    const view = await onS("/public-view", { method: "PUT", headers: admin, body: JSON.stringify({ ...surface, visitors: { signIn: ["key"] } }) });
    assert.equal(view.status, 200, await view.clone().text());
    const identity = await publicAppToken(onS, "acme/acme-scanner");
    const cal = await keySignIn(onS);
    const call = (type: string, config: Record<string, unknown> = {}) => stepCall(onS, "/public/mcp", type, config, { authorization: `Bearer ${cal.token}` }, identity);
    assert.equal((await call("stakwork/stakwork/me")).error, undefined);
    for (let i = 0; i < 3; i++) assert.match((await call("stakwork/stakwork/next", { type: "house-pages" })).error ?? "", /not_this_page/);

    // Jo sees the copy and what the worker's calls did, the worker by no name.
    const served = await scanner();
    assert.deepEqual([served.copy?.name, served.usage?.day.calls, served.usage?.day.errors], ["acme/acme-scanner", 4, 3]);
    assert.deepEqual(served.usage?.types.map((t) => [t.type, t.calls, t.errors]), [["stakwork/stakwork/next", 3, 3], ["stakwork/stakwork/me", 1, 0]]);
    assert.ok(served.here!.publishedAt! <= served.copy!.copiedAt, "the copy is of the version live here");
    assert.doesNotMatch(JSON.stringify(served), new RegExp(cal.actor));

    // A new version here: the page says the copy is older, until a worker opens it again. (A version's time is to the second.)
    await sleep(1100);
    const again = await publishApp(A, "acme-scanner", workPage("  scan-pages:\n    title: Scan the pages\n    start: pages-flow").replace("title: Acme scanner", "title: Acme scanner 2"));
    assert.ok(again.ok, again.ok ? "" : again.errors.join("\n"));
    const newer = await scanner();
    assert.notEqual(newer.here?.version, before.here?.version);
    assert.ok(newer.here!.publishedAt! > newer.copy!.copiedAt);

    // Acme's admins alone.
    await assert.rejects(step(A, `${CLIENT}/work-pages`, {}, "kim", { name: `${CLIENT}/link` }), /admin_only/);
  });

  it("live work: each worker's turn has a room of its own, a paired device here joins it, and it closes as the turn ends", async () => {
    const { A, S } = boxes;
    const { keySignIn, publicAppToken, stepCall } = await from("test-util/public-door.ts");
    const WebSocket = createRequire(join(STRUT, "package.json"))("ws");
    const onS = (path: string, init: RequestInit = {}) => S.strut.app.request(`${S.url}${path}`, init);
    // Stakwork's video server: its workers' copy of the page joins that one alone.
    for (const [name, value] of [["LIVEKIT_URL", "wss://video.stakwork.test"], ["LIVEKIT_API_KEY", "key"], ["LIVEKIT_API_SECRET", "secret"]]) {
      assert.equal((await req(S, `/secrets/${name}`, { method: "PUT", body: { value } })).status, 200);
    }
    const page = workPage("  drive:\n    title: Free a robot\n    live: true\n    leaseSeconds: 600\n    answer: { type: object, properties: { freed: { type: boolean } } }")
      .replace("permissions: [camera]", "permissions: [live-video]\ncsp: { resourceDomains: [https://elsewhere.test] }");
    const published = await publishApp(A, "acme-drive", page);
    assert.ok(published.ok, published.ok ? "" : published.errors.join("\n"));
    await staff("save-skill", { name: "drive", enabled: true, open: true });
    const identity = await publicAppToken(onS, "acme/acme-drive");
    const copy = (await S.strut.workspace.getApp("acme/acme-drive"))!.manifest;
    assert.deepEqual([copy.permissions, copy.csp], [["live-video"], { resourceDomains: ["https://video.stakwork.test"] }]);

    await A.strut.workspace.publishWorkflow("asks-drive", "v1", {
      steps: [
        { id: "ask", type: "human", config: { task: "drive", show: { robot: "Rover", why: "Stuck on a rug", device: "rover1" } } },
        { id: "done", type: "pack", config: { freed: "{{ ask.answer.freed }}", by: "{{ ask.by }}" } },
      ],
    });
    const device = (id: string, wait = 0) => step(A, `${CLIENT}/live-ticket`, { wait }, `device:${id}`);
    assert.deepEqual(await device("rover1"), { state: "ended" }, "nothing is asked about it yet");
    const runId = await launch(A, "asks-drive");
    await askOf(runId);
    assert.deepEqual(await device("rover1"), { state: "waiting" });
    assert.deepEqual(await device("rover2"), { state: "ended" }, "another device here is told of nothing");
    await assert.rejects(step(A, `${CLIENT}/live-ticket`, {}, "jo", { name: `${CLIENT}/link`, admin: true }), /devices_only/);

    // Two workers, each on the page Stakwork serves.
    const person = async () => {
      const who = await keySignIn(onS);
      const call = async (type: string, config: Record<string, unknown> = {}) => {
        const r = await stepCall(onS, "/public/mcp", `stakwork/stakwork/${type}`, config, { authorization: `Bearer ${who.token}` }, identity);
        assert.equal(r.error, undefined, r.error);
        return r.result;
      };
      return { actor: who.actor as string, call };
    };
    const [ann, bea] = [await person(), await person()];
    const waits = device("rover1", 10_000);
    const mine = await ann.call("next", { type: "drive" });
    assert.deepEqual(mine.show, { robot: "Rover", why: "Stuck on a rug" }, "the device's id stays on Acme's box");
    assert.match(mine.live.channel, /^[\w-]{20,}$/);
    const claims = (token: string) => JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString());
    assert.equal(mine.live.video.url, "wss://video.stakwork.test");
    const ticket = await waits;
    assert.equal(ticket.state, "here");
    assert.match(ticket.by, /^Worker [0-9a-f]{6}$/);
    assert.doesNotMatch(JSON.stringify({ ...ticket, token: claims(ticket.token.replace(/^[^.]*\./, "x.")) ?? "" }), new RegExp(ann.actor));
    const [sees, sends] = [claims(mine.live.video.token).video, claims(ticket.video.token).video];
    assert.equal(sees.room, sends.room);
    assert.deepEqual([sees.canPublish, sees.canSubscribe, sends.canPublish, sends.canSubscribe], [false, true, true, false]);

    // The device joins, and the room holds the two of them.
    const join_ = async (t: { url: string; path: string; token: string }) => {
      const ws = new WebSocket(`${t.url.replace(/^http/, "ws")}${t.path}?token=${encodeURIComponent(t.token)}`);
      const frames: Array<Record<string, unknown>> = [];
      ws.on("message", (m: Buffer) => frames.push(JSON.parse(String(m))));
      const closed = new Promise<void>((r) => ws.on("close", () => r()));
      await new Promise((ok, no) => (ws.on("open", ok), ws.on("error", no)));
      return { ws, frames, closed };
    };
    const robot = await join_(ticket);
    robot.ws.send(JSON.stringify({ op: "send", messages: [{ key: "status", data: { moving: false } }] }));
    const room = { name: "acme/acme-drive", version: "" };
    const heard = await until(() => S.strut.services.channels.read(room, mine.live.channel), (r: { messages: unknown[] }) => r.messages.length > 0, "the room hears the robot");
    assert.deepEqual(heard.messages[0].data, { moving: false });

    // She gives it back: the room closes at once, and the robot is out of it.
    await ann.call("skip", { lease: mine.lease });
    await robot.closed;
    assert.deepEqual(await device("rover1"), { state: "waiting" });
    // Her ticket opens nothing now.
    await assert.rejects(join_(ticket));

    // Bea's turn is another room.
    const hers = await bea.call("next", { type: "drive" });
    assert.notEqual(hers.live.channel, mine.live.channel);
    const second = await device("rover1");
    assert.notEqual(second.by, ticket.by);
    const again = await join_(second);
    await bea.call("submit", { lease: hers.lease, answer: { freed: true } });
    await again.closed;
    const done = await ended(A, "asks-drive", runId);
    assert.deepEqual([done.status, done.output.freed, done.output.by], ["success", true, second.by]);
    assert.deepEqual(await device("rover1"), { state: "ended" });
  });

  it("a work page Stakwork's box could not copy: the page says which version, when, and why, in Acme's words, until a copy works", async () => {
    const { copyFailedText } = (await import(pathToFileURL(join(HERE, "apps/link/src/lib/view.ts")).href)) as { copyFailedText: (why: string) => string };
    // Stakwork's reasons, as Acme reads them.
    assert.equal(copyFailedText('journeys/scan-a-document.yaml: no app "documents" on this server'), "its test names an app Stakwork doesn't have (documents)");
    assert.equal(copyFailedText("fetch failed"), "Stakwork couldn't reach this box");
    assert.equal(copyFailedText('acme lists no app "acme-scanner" to this box'), "the link doesn't share it with Stakwork");
    assert.equal(copyFailedText("src/App.tsx:3: something else; and more"), "src/App.tsx:3: something else");

    const { A, S } = boxes;
    type Page = { app: string; copy?: { version: string }; here?: { version: string }; copyFailed?: { version?: string; at: number; why: string } };
    const scanner = async (): Promise<Page> => (await jo("work-pages", {})).pages.find((p: Page) => p.app === "acme-scanner");
    /** A worker opens Acme's page on Stakwork's box, `ahead` ms from now: past the minute Stakwork's box waits before asking Acme's again. */
    const opened = async (ahead: number) => {
      mock.timers.enable({ apis: ["Date"], now: Date.now() + ahead });
      try {
        return (await S.strut.app.request("http://stakwork.test/public/apps/acme/acme-scanner")).status;
      } finally {
        mock.timers.reset();
      }
    };
    /** An app of Acme's, published from its files. */
    const publishFiles = async (name: string, files: Record<string, string>) => {
      const dir = await mkdtemp(join(roots[0]!, "app-"));
      for (const [path, body] of Object.entries(files)) {
        await mkdir(join(dir, path, ".."), { recursive: true });
        await writeFile(join(dir, path), body);
      }
      const r = await A.strut.apps.publish(dir, name, { surface: "person" });
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    };
    const yaml = workPage("  scan-pages:\n    title: Scan the pages\n    start: pages-flow");
    const was = await scanner();
    assert.ok(was.copy, JSON.stringify(was));

    // Acme's next version imports a kit of Acme's (strut's plans/apps.md §3.4), which Stakwork's box does not have.
    await publishFiles("acme/ui", { "app.yaml": "title: UI\n", "src/index.ts": 'export const PILL = "Acme";\n', "src/App.tsx": "export default () => null;\n" });
    await publishFiles("acme-scanner", { "app.yaml": yaml, "src/App.tsx": 'import { PILL } from "acme/ui";\nexport default function App() { return <main>{PILL}</main>; }\n' });
    const before = Date.now();
    assert.equal(await opened(61_000), 200, "workers still get the copy Stakwork has");
    const failed = await scanner();
    assert.equal(failed.copy?.version, was.copy!.version);
    assert.equal(failed.copyFailed?.version, failed.here?.version);
    assert.ok(failed.copyFailed!.at >= before, String(failed.copyFailed!.at));
    assert.equal(copyFailedText(failed.copyFailed!.why), "its code imports acme/ui, which Stakwork doesn't have");

    // A version that builds there: copied, and the page says nothing more of it.
    await publishFiles("acme-scanner", { "app.yaml": yaml, "src/App.tsx": "export default function App() { return <main>fixed</main>; }\n" });
    assert.equal(await opened(125_000), 200);
    const fixed = await scanner();
    assert.notEqual(fixed.copy?.version, was.copy!.version);
    assert.equal(fixed.copyFailed, undefined);
  });

  it("the check-in with Stakwork's box out of reach says so on the page, and fails no run; a work page's publish fails", async () => {
    const { A, S } = boxes;
    assert.equal((await req(A, "/peers/stakwork", { method: "PUT", body: { baseUrl: "http://127.0.0.1:9", token: tokens.acmeOnS, label: "Stakwork" } })).status, 200);
    try {
      const out = await checkIn();
      assert.equal(out.ok, false);
      const status = await jo("status", {});
      assert.equal(status.link.ok, false);
      assert.ok(status.link.error, JSON.stringify(status.link));
      // A work page published now fails, saying so: its work would not reach Stakwork.
      const down = await publishApp(A, "acme-scanner", workPage("  scan-pages:\n    title: Scan every page"));
      assert.equal(down.ok, false);
      assert.match(down.ok ? "" : down.errors.join("\n"), /could not be reached/);
    } finally {
      assert.equal((await req(A, "/peers/stakwork", { method: "PUT", body: { baseUrl: S.url, token: tokens.acmeOnS, label: "Stakwork" } })).status, 200);
    }
    assert.equal((await jo("status", {})).link.ok, true);
  });

  // ── PRACTICE (steps/_practice.ts): Acme's admins try a work page of theirs on their own box ──

  /** Jo, Acme's admin, on a work page of Acme's on their box: the page's worker steps. */
  const tries = (page: string) => (job: string, config: Record<string, unknown> = {}) => step(boxes.A, `${CLIENT}/${job}`, config, "jo", { name: page, admin: true });
  const text = (name: string, body: string, at?: number) => ({ name, mediaType: "text/plain", data: b64(body), ...(at !== undefined ? { at } : {}) });

  it("practice: Jo tries a work page on Acme's box; the check sends it back once, then says OK, and the workflow starts with the pages, by Practice; nothing reaches Stakwork", async () => {
    const { A } = boxes;
    await A.strut.workspace.publishWorkflow("try-flow", "v1", {
      steps: [
        { id: "scan", type: "human", config: { task: "try-pages" } },
        { id: "done", type: "pack", config: { title: "{{ scan.answer.title }}", by: "{{ scan.by }}", pages: "{{ scan.attachments }}" } },
      ],
    });
    await A.strut.workspace.setWorkflowOwner("try-flow", "jo");
    const published = await publishApp(
      A,
      "acme-try",
      workPage(
        [
          "  try-pages:",
          "    title: Scan the pages",
          "    answer: { type: object, properties: { title: { type: string } } }",
          "    attachments: { min: 1, max: 5, types: [text/plain] }",
          "    keep: true",
          "    start: try-flow",
          "    check: scan-check",
          "  try-asked:",
          "    title: Asked by a workflow",
        ].join("\n"),
      ),
    );
    assert.ok(published.ok, published.ok ? "" : published.errors.join("\n"));
    const page = tries("acme-try");

    // Who: Jo is a worker here for this page's work, unpaid; a member who is not an admin may try nothing.
    const me = await page("me");
    assert.equal(me.status, "active");
    assert.deepEqual(me.types.map((t: { name: string; payMsat: number }) => `${t.name} ${t.payMsat}`).sort(), ["try-asked 0", "try-pages 0"]);
    assert.deepEqual(me.balance, { totalMsat: 0, heldMsat: 0, withdrawableMsat: 0 });
    assert.equal((await step(A, `${CLIENT}/me`, {}, "kim", { name: "acme-try" })).status, "new");
    await assert.rejects(step(A, `${CLIENT}/next`, { type: "try-pages" }, "kim", { name: "acme-try" }), /not_active/);

    // A try of work saved as it goes: marked practice, unpaid, no time limit; asked again while empty, the same one.
    const got = await page("next", { type: "try-pages" });
    assert.deepEqual([got.type, got.practice, got.kept, got.payMsat, got.attachments], ["try-pages", true, true, 0, { min: 1, max: 5, types: ["text/plain"] }]);
    assert.equal((await page("next", { type: "try-pages" })).lease, got.lease);
    // Work this box's workflows ask for has nothing to try here.
    assert.deepEqual(await page("next", { type: "try-asked" }), { none: true });

    // Saved a page at a time; a save sent again adds nothing; a type the work does not take is refused.
    let saved = await page("save", { lease: got.lease, add: [text("p1.txt", "Chapter 1")], answer: { title: "On Lost Maps" } });
    assert.deepEqual(saved.files.map((f: { name: string }) => f.name), ["p1.txt"]);
    saved = await page("save", { lease: got.lease, add: [text("p1.txt", "Chapter 1")] });
    assert.equal(saved.files.length, 1);
    await assert.rejects(page("save", { lease: got.lease, add: [{ name: "x.png", mediaType: "image/png", data: b64("png") }] }), /bad_answer/);
    // Another person's try is not theirs.
    await assert.rejects(step(A, `${CLIENT}/save`, { lease: got.lease, add: [text("p2.txt", "x")] }, "lee", { name: "acme-try", admin: true }), /no_lease/);

    // Handed in: the check runs here, on its first page, and sends it back.
    assert.deepEqual(await page("submit", { lease: got.lease }), { ok: true, judging: true });
    const back = await until(
      async () => (await page("history", { kept: true })).items.find((i: { lease: string }) => i.lease === got.lease),
      (i) => i?.review?.verdict === "rejected",
      "the check sends the try back",
    );
    assert.equal(back.review.why, "Start with the title page");
    assert.equal(back.status, "submitted");

    // Fixed: the title page goes first, and the check says OK.
    const fix = await page("next", { from: got.lease });
    assert.equal(fix.lease, got.lease);
    assert.equal(fix.sentBack.why, "Start with the title page");
    saved = await page("save", { lease: got.lease, add: [text("p0.txt", "Title: On Lost Maps", 0)] });
    assert.deepEqual(saved.files.map((f: { name: string }) => f.name), ["p0.txt", "p1.txt"]);
    await page("submit", { lease: got.lease });
    const ok = await until(
      async () => (await page("history", { lease: got.lease })).items[0],
      (i) => i?.review?.verdict === "ok" && !!i?.reply,
      "the check says OK and the workflow starts",
    );
    assert.deepEqual(ok.kept.files.map((f: { name: string }) => f.name), ["p0.txt", "p1.txt"]);
    const file = await page("file", { lease: got.lease, path: ok.kept.files[0].path });
    assert.equal(Buffer.from(file.base64 ?? "", "base64").toString() || file.text, "Title: On Lost Maps");

    // The workflow the work starts ran with the try, as its owner, by Practice.
    const done = await ended(A, "try-flow", ok.reply.show.runId);
    assert.equal(done.status, "success", JSON.stringify(done.error));
    assert.equal(done.actor, "jo");
    assert.deepEqual([done.output.title, done.output.by], ["On Lost Maps", "Practice"]);
    assert.deepEqual(done.output.pages.map((p: { name: string }) => p.name), ["p0.txt", "p1.txt"]);
    assert.equal(Buffer.from(await A.strut.services.artifacts.read(ok.reply.show.runId, done.output.pages[1].path)).toString(), "Chapter 1");
    // Its two checks ran here; nothing of it reached Stakwork.
    const checks = await nodes(A, CLIENT, "StakworkClientCheck", { task: got.lease });
    assert.deepEqual(checks.map((c) => c.properties.status).sort(), ["ok", "rejected"]);
    assert.deepEqual((await staff("tasks", { skill: "try-pages" })).tasks, []);
    // On the Stakwork page, among Acme's tasks: the try, by Practice, with its answer and pages, what its checks said, and its run.
    const listed = (await jo("tasks", {})).tasks.find((t: { id: string }) => t.id === got.lease);
    assert.deepEqual([listed?.practice, listed?.state, listed?.by, listed?.skill], [true, "accepted", "Practice", "try-pages"]);
    assert.ok((await jo("tasks", { skill: "try-pages" })).tasks.some((t: { id: string }) => t.id === got.lease));
    assert.ok(!(await jo("tasks", { skill: "pet-match" })).tasks.some((t: { id: string }) => t.id === got.lease));
    const opened = await jo("task", { id: got.lease });
    assert.deepEqual(opened.task.answer, { title: "On Lost Maps" });
    assert.deepEqual(opened.task.attachments.map((f: { name: string }) => f.name), ["p0.txt", "p1.txt"]);
    assert.deepEqual(opened.checks.map((c: { status: string }) => c.status), ["rejected", "ok"]);
    assert.deepEqual(opened.run, { workflow: "try-flow", runId: ok.reply.show.runId });
    const page0 = await jo("task-file", { task: got.lease, path: opened.task.attachments[0].path, small: true });
    assert.equal(page0.text, "Title: On Lost Maps");

    // A new try, let go: gone, with nothing handed in.
    const other = await page("next", { type: "try-pages" });
    assert.notEqual(other.lease, got.lease);
    await page("skip", { lease: other.lease });
    assert.ok(!(await page("history", {})).items.some((i: { lease: string }) => i.lease === other.lease));
  });

  it("practice: a box with no link to Stakwork keeps a page's work here, and its admin tries it there", async () => {
    const { A, S } = boxes;
    await A.strut.workspace.publishWorkflow("offline-flow", "v1", {
      steps: [
        { id: "scan", type: "human", config: { task: "offline-scan" } },
        { id: "done", type: "pack", config: { by: "{{ scan.by }}", pages: "{{ scan.attachments }}" } },
      ],
    });
    await A.strut.workspace.setWorkflowOwner("offline-flow", "jo");
    assert.equal((await req(A, "/peers/stakwork", { method: "DELETE" })).status, 200);
    try {
      const published = await publishApp(A, "acme-offline", workPage("  offline-scan:\n    title: Scan offline\n    attachments: { max: 3, types: [text/plain] }\n    start: offline-flow"));
      assert.ok(published.ok, published.ok ? "" : published.errors.join("\n"));
      // Another app here that declares the same work is refused.
      const taker = await publishApp(A, "acme-offline-2", workPage("  offline-scan:\n    title: Mine"));
      assert.equal(taker.ok, false);
      assert.match(taker.ok ? "" : taker.errors.join("\n"), /offline-scan is acme-offline's work/);
      // Work handed in whole, which a worker starts: no check named, so it is accepted as it is handed in.
      const page = tries("acme-offline");
      const got = await page("next", { type: "offline-scan" });
      assert.deepEqual([got.practice, got.kept], [true, undefined]);
      assert.ok(got.expires > Date.now() && got.expires < Date.now() + 601_000, String(got.expires));
      await assert.rejects(page("submit", { lease: got.lease, answer: { extra: 1 } }), /bad_answer/);
      assert.deepEqual(await page("submit", { lease: got.lease, answer: {}, attachments: [text("a.txt", "one")] }), { ok: true });
      const item = (await page("history", {})).items.find((i: { lease: string }) => i.lease === got.lease);
      assert.equal(item.review.verdict, "ok");
      const done = await ended(A, "offline-flow", item.reply.show.runId);
      assert.equal(done.status, "success", JSON.stringify(done.error));
      assert.deepEqual([done.output.by, done.output.pages.map((p: { name: string }) => p.name)], ["Practice", ["a.txt"]]);
    } finally {
      assert.equal((await req(A, "/peers/stakwork", { method: "PUT", body: { baseUrl: S.url, token: tokens.acmeOnS, label: "Stakwork" } })).status, 200);
    }
    // Stakwork never heard of it.
    assert.ok(!(await staff("skills", {})).skills.some((k: { name: string }) => k.name === "offline-scan"));
  });

  // ── A JOURNEY'S COPY of Acme's box (strut's journeys: a page's tests), with practice underneath ──

  /** Call a page's step on a journey's copy as one of its people, as the page does: its identity, then `step_run`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const onCopy = async (copy: any, actor: string, app: string, type: string, config: Record<string, unknown> = {}): Promise<any> => {
    const listed = ((await (await copy.request("/apps")).json()) as { apps: Array<{ name: string; activeVersion?: string }> }).apps.find((a) => a.name === app);
    assert.ok(listed, `the copy has ${app}`);
    const base = `/apps/${encodeURIComponent(app)}/${listed.activeVersion ?? "v1"}/files`;
    const { token } = (await (await copy.request(base)).json()) as { token: string };
    const identity = /name="strut-app-token" content="([^"]+)"/.exec(await (await copy.request(`${base}/dist/index.html?t=${encodeURIComponent(token)}`)).text())?.[1];
    assert.ok(identity, `${app} on the copy has an identity`);
    const res = await copy.fetch(
      new Request("http://journey.local/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "step_run", arguments: { app: identity, type, config } } }),
      }),
      actor,
    );
    const body = await res.text();
    const line = body.split("\n").find((l) => l.startsWith("data: "));
    const msg = JSON.parse(line ? line.slice(6) : body);
    if (msg.error) throw new Error(`${type}: ${JSON.stringify(msg.error)}`);
    const text = msg.result?.content?.[0]?.text ?? "null";
    if (msg.result?.isError) throw new Error(`${type}: ${text}`);
    return JSON.parse(text);
  };

  it("journeys: Acme's page plays on a throwaway copy of its box in practice mode; the journey's worker answers a run's ask and tries the scanner, with the box's check and workflows; nothing reaches Stakwork or Acme's box", async () => {
    const { A } = boxes;
    const { openCopy, sourcePackages } = await from("journeys/copy.ts");
    const { parseJourney } = await from("journeys/journey.ts");
    const { Recorder } = await from("journeys/recorded.ts");
    const { packageCache } = await from("packages/cache.ts");
    const { listInstalledPackages } = await from("packages/installed.ts");
    // A workflow that asks for work the page declares, with a file of its own for the worker.
    await A.strut.workspace.publishWorkflow("asks-try", "v1", {
      steps: [
        { id: "photos", type: "write-files", config: { files: { "photos/map.txt": "A map of Ely" } } },
        { id: "ask", type: "human", config: { task: "try-asked", show: { place: "Ely" }, files: ["photos/*.txt"] } },
        { id: "done", type: "pack", config: { said: "{{ ask.answer.said }}", by: "{{ ask.by }}" } },
      ],
    });
    await A.strut.workspace.setWorkflowOwner("asks-try", "jo");
    const published = await publishApp(
      A,
      "acme-try",
      workPage(
        [
          "  try-pages:",
          "    title: Scan the pages",
          "  try-asked:",
          "    title: Asked by a workflow",
          "    answer: { type: object, properties: { said: { type: string } } }",
        ].join("\n"),
      ),
    );
    assert.ok(published.ok, published.ok ? "" : published.errors.join("\n"));

    // The journey's setup is strut's own call alone.
    await assert.rejects(step(A, `${CLIENT}/journey-seed`, { ask: {}, people: { worker: { actor: "kim", invited: true } } }, "jo", { name: "acme-try", admin: true }), /strut_only/);

    const cache = packageCache(roots[1]!);
    const source = {
      workspace: A.strut.workspace,
      apps: A.strut.apps,
      registry: () => A.strut.getRegistry(),
      request: (path: string, init: RequestInit = {}) => A.strut.app.request(path, { ...init, headers: { ...admin, ...((init.headers as Record<string, string>) ?? {}) } }),
      kit,
      packages: async () => sourcePackages(await listInstalledPackages({ workspace: A.strut.workspace, cache, graph: A.graph }), (d: string) => cache.dirOf(d)),
      runPackageStep: async (type: string, pkg: string, config: Record<string, unknown>) => {
        const r = await runSingleStep(type, A.strut.getRegistry(), A.strut.services, { config, literalConfig: true, package: pkg });
        if (r.status !== "success") throw new Error(r.error?.message ?? r.status);
        return r.output;
      },
    };
    const journey = parseJourney(
      [
        "claim: A worker answers a run's ask and scans pages on Acme's work page",
        "as: worker",
        "seed:",
        "  task_types: [try-pages, try-asked]",
        "  packages:",
        `    ${CLIENT}: { start: [asks-try] }`,
        "apps: []",
        "steps:",
        "  - open: .",
        "",
      ].join("\n"),
      "acme-try",
    );
    const copy = await openCopy(source, { journey, apps: [{ name: "acme-try" }], fixtures: join(roots[1]!, "fixtures"), recorder: await Recorder.open(join(roots[1]!, "rec", "try.json"), "free") });
    try {
      const worker = copy.persona("worker")!.actor;
      const page = (type: string, config: Record<string, unknown> = {}) => onCopy(copy, worker, "acme-try", `${CLIENT}/${type}`, config);
      // The journey's worker may try the page's work; someone it did not invite may not.
      const me = await page("me");
      assert.equal(me.status, "active");
      assert.deepEqual(me.types.map((t: { name: string }) => t.name).sort(), ["try-asked", "try-pages"]);
      const uninvited = copy.persona("uninvited")!.actor;
      assert.equal((await onCopy(copy, uninvited, "acme-try", `${CLIENT}/me`)).status, "new");
      await assert.rejects(onCopy(copy, uninvited, "acme-try", `${CLIENT}/next`, { type: "try-asked" }), /not_active/);

      // The run strut started on the copy asked: its ask is a try there, with the run's file.
      const asked = await page("next", { type: "try-asked" });
      assert.deepEqual([asked.practice, asked.show, asked.files], [true, { place: "Ely" }, ["map.txt"]]);
      const map = await page("file", { lease: asked.lease, path: "map.txt" });
      assert.equal(map.text ?? Buffer.from(map.base64, "base64").toString(), "A map of Ely");
      assert.deepEqual(await page("submit", { lease: asked.lease, answer: { said: "Ely" } }), { ok: true });
      const runs = async (workflow: string) => {
        const r = (await (await copy.request(`/workflows/${workflow}/runs`)).json()) as { runs?: Array<{ runId: string; status: string }> } | Array<{ runId: string; status: string }>;
        return Array.isArray(r) ? r : (r.runs ?? []);
      };
      const run = await until(() => runs("asks-try"), (r) => r.some((x) => x.status === "success"), "the run that asked goes on");
      const done = (await (await copy.request(`/workflows/asks-try/runs/${run.find((x) => x.status === "success")!.runId}`)).json()) as { output?: { said?: string; by?: string } };
      assert.deepEqual([done.output?.said, done.output?.by], ["Ely", "Practice"]);

      // Work saved as it goes, with the box's check and the workflow it starts, read off Acme's box.
      const got = await page("next", { type: "try-pages" });
      assert.deepEqual([got.kept, got.practice], [true, true]);
      await page("save", { lease: got.lease, add: [text("t.txt", "Title: On Ely"), text("c.txt", "Chapter 1")], answer: { title: "On Ely" } });
      assert.deepEqual(await page("submit", { lease: got.lease }), { ok: true, judging: true });
      const item = await until(
        async () => (await page("history", { lease: got.lease })).items[0],
        (i) => i?.review?.verdict === "ok" && !!i?.reply,
        "the box's check says OK on the copy, and its workflow starts",
      );
      const flow = await until(
        async () => (await (await copy.request(`/workflows/try-flow/runs/${item.reply.show.runId}`)).json()) as { status?: string; output?: { by?: string; pages?: Array<{ name: string }> } },
        (r) => r.status === "success",
        "the workflow the work starts ends on the copy",
      );
      assert.equal(flow.output?.by, "Practice");
      assert.deepEqual(flow.output?.pages?.map((p) => p.name), ["t.txt", "c.txt"]);
    } finally {
      await copy.close();
    }
    // Acme's box is not the copy: it is no journey's copy, and nothing ran there.
    assert.deepEqual(await nodes(A, CLIENT, "StakworkClientJourney"), []);
    assert.ok(!(await nodes(A, CLIENT, "StakworkClientPractice")).some((p) => p.properties.ask_id), "no try a run asked is on Acme's box");
    assert.deepEqual((await staff("tasks", { skill: "try-asked" })).tasks, []);
  });

  /** Call a step as a page of a box does, through its own door: the page's identity, then `step_run` on `/mcp`, as `as`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const asPage = async (box: Box, app: string, as: string, type: string, config: Record<string, unknown> = {}, bearer?: string): Promise<any> => {
    const listed = (req(box, "/apps").then((r) => r.json()) as Promise<{ apps: Array<{ name: string; activeVersion?: string }> }>);
    const found = (await listed).apps.find((a) => a.name === app);
    assert.ok(found, `${box.name} has ${app}`);
    const base = `/apps/${encodeURIComponent(app)}/${found.activeVersion ?? "v1"}/files`;
    const { token } = (await req(box, base)).json() as { token: string };
    const identity = /name="strut-app-token" content="([^"]+)"/.exec((await req(box, `${base}/dist/index.html?t=${encodeURIComponent(token)}`)).text)?.[1];
    assert.ok(identity, `${app} on ${box.name} has an identity`);
    const res = await box.strut.app.request("/mcp", {
      method: "POST",
      // `bearer`: by a person's token, as the other box calls, not the box's own key.
      headers: { ...admin, accept: "application/json, text/event-stream", ...(bearer ? { authorization: `Bearer ${bearer}` } : { "x-strut-actor": as }) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "step_run", arguments: { app: identity, type, config } } }),
    });
    const body = await res.text();
    const line = body.split("\n").find((l) => l.startsWith("data: "));
    const msg = JSON.parse(line ? line.slice(6) : body);
    if (msg.error) throw new Error(`${type}: ${JSON.stringify(msg.error)}`);
    const text = msg.result?.content?.[0]?.text ?? "null";
    if (msg.result?.isError) throw new Error(`${type}: ${text}`);
    return JSON.parse(text);
  };

  it("the page shows each work page's tests, its journeys as they stand, and runs them", async () => {
    const { A } = boxes;
    // A work page of Acme's with a journey beside its app.yaml.
    const dir = join(roots[0]!, `app-A-acme-tested-${Date.now()}`);
    await mkdir(join(dir, "src"), { recursive: true });
    await mkdir(join(dir, "journeys"), { recursive: true });
    await writeFile(join(dir, "app.yaml"), workPage("  tested-pages:\n    title: Tested pages\n    keep: true\n    attachments: { max: 5, types: [text/plain] }"));
    await writeFile(join(dir, "src", "App.tsx"), "export default function App() { return <main>Tested pages</main>; }\n");
    await writeFile(join(dir, "journeys", "scan.yaml"), "claim: A worker scans the pages and sends them\nas: worker\nseed:\n  task_types: [tested-pages]\nsteps:\n  - open: .\n  - expect: { text: [Tested pages] }\n");
    const published = await A.strut.apps.publish(dir, "acme-tested", { surface: "person" });
    assert.ok(published.ok, published.ok ? "" : published.errors.join("\n"));

    // The page reads them through its own door, as Jo: never run yet.
    const page = (type: string, config: Record<string, unknown> = {}) => asPage(A, `${CLIENT}/link`, "jo", type, config);
    const claims = await until(() => page("app/claims", { name: "acme-tested" }), (c) => c?.journeys?.length === 1, "the page's journey is recorded as its claim");
    assert.deepEqual(
      claims.journeys.map((j: { journey: string; claim: string; status: string }) => [j.journey, j.claim, j.status]),
      [["scan", "A worker scans the pages and sends them", "unknown"]],
    );
    // Run starts strut's own journeys workflow for that page, and the page follows it.
    const started = await page(`${CLIENT}/run-tests`, { app: "acme-tested" });
    assert.ok(started.runId, JSON.stringify(started));
    const run = await until(() => page(`${CLIENT}/test-run`, { runId: started.runId }), (r) => r.status !== "running" && r.status !== "waiting", "the tests' run ends", 60_000);
    assert.ok(["success", "error"].includes(run.status), JSON.stringify(run));
    // Only a work page of this box; strut's other test steps stay out of the page's reach; and only for an admin.
    await assert.rejects(page(`${CLIENT}/run-tests`, { app: `${CLIENT}/link` }), /not_a_work_page/);
    await assert.rejects(page("app/verify", { apps: ["acme-tested"] }), /app\/verify/);
    await assert.rejects(step(A, `${CLIENT}/run-tests`, { app: "acme-tested" }, "kim", { name: `${CLIENT}/link` }), /admin_only/);
  });

  it("Connect: a box asks Stakwork, staff approve, and both boxes hold a link that lasts; it is renewed halfway through its year", async () => {
    const { S, A } = boxes;
    const CONNECT = "stakwork/stakwork/connect";
    const DAY = 86_400_000;
    const page = (type: string, config: Record<string, unknown> = {}) => asPage(A, `${CLIENT}/link`, "jo", `${CLIENT}/${type}`, config);
    const link = async () => (await page("status")).link;
    const connect = () => page("connect", { company: "Acme Pets", url: `${A.url}/`, stakworkUrl: S.url });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const requests = async (): Promise<any[]> => (await staff("customers", {})).requests;
    const peers = async (box: Box) => ((await req(box, "/peers")).json() as { peers: Array<{ id: string; baseUrl: string }> }).peers.map((p) => [p.id, p.baseUrl]);
    const node = async () => (await nodes(A, CLIENT, "StakworkClientLink", { name: "stakwork" }))[0]?.properties ?? {};

    // An admin's alone; and Stakwork answers only a box that asked.
    for (const type of ["connect", "unlink"]) await assert.rejects(step(A, `${CLIENT}/${type}`, { company: "x", url: A.url }, "kim", { name: `${CLIENT}/link` }), /admin_only/);
    await assert.rejects(step(A, `${CLIENT}/connected`, { token: "x" }, "kim", { name: `${CLIENT}/link` }), /not_stakwork/);
    await assert.rejects(connect(), /connected already|connected to Stakwork already/);

    // Disconnected here, and gone from Stakwork: a box nobody linked.
    await page("unlink");
    assert.equal((await req(S, "/peers/acme", { method: "DELETE" })).status, 200);
    assert.deepEqual([(await link()).linked, (await link()).askedAt, (await link()).refused], [false, undefined, undefined]);
    await assert.rejects(step(A, `${CLIENT}/connected`, { token: "x" }, "stakwork", { name: `${CLIENT}/link` }), /not_asked/);

    // Stakwork takes requests once its staff open the door; until then the page says why.
    await assert.rejects(connect());
    assert.equal((await link()).askedAt, undefined);
    const pub = await req(S, "/public-view", { method: "PUT", body: { runnable: [{ kind: "workflow", name: CONNECT }] } });
    assert.equal(pub.status, 200, pub.text);

    // Asked, and refused: the page says so.
    await connect();
    assert.equal(typeof (await link()).askedAt, "number");
    let [r] = await requests();
    assert.deepEqual([r.company, r.url, r.contact], ["Acme Pets", A.url, "jo"]);
    await staff("answer-connect", { id: r.id, approve: false });
    assert.deepEqual([(await link()).linked, (await link()).askedAt, (await link()).refused], [false, undefined, true]);
    assert.deepEqual(await requests(), []);

    // Asked again, from two presses: one request. Its pass opens this package's page here and nothing else.
    await connect();
    await connect();
    assert.equal((await requests()).length, 1);
    [r] = await requests();
    const pass = (await nodes(S, "stakwork/stakwork", "StakworkRequest"))[0]!.properties.pass as string;
    const seen = await A.strut.app.request("/apps", { headers: { authorization: `Bearer ${pass}` } });
    assert.deepEqual(((await seen.json()) as { apps: Array<{ name: string }> }).apps.map((a) => a.name), [`${CLIENT}/link`]);
    for (const path of ["/peers", "/secrets", "/workflows"]) assert.notEqual((await A.strut.app.request(path, { headers: { authorization: `Bearer ${pass}` } })).status, 200, path);
    for (const type of ["status", "connect", "unlink", "set-work", "tasks"]) await assert.rejects(asPage(A, `${CLIENT}/link`, "stakwork", `${CLIENT}/${type}`, { company: "x", url: A.url, id: "x", name: "x" }, pass), /admin_only/, type);

    // Approved: a customer named by its company, and a link both ways.
    const { customer } = await staff("answer-connect", { id: r.id, approve: true });
    assert.deepEqual([customer.id, customer.company, customer.contactName], ["acme-pets", "Acme Pets", "jo"]);
    assert.deepEqual(await requests(), []);
    assert.equal((await nodes(S, "stakwork/stakwork", "StakworkRequest")).length, 0, "the pass is gone with it");
    assert.deepEqual(await peers(S), [["acme-pets", A.url]]);
    assert.deepEqual(await peers(A), [["stakwork", S.url]]);
    const now = await link();
    assert.deepEqual([now.ok, now.linked, now.askedAt, now.refused], [true, true, undefined, undefined], JSON.stringify(now));
    assert.equal((await staff("customers", {})).customers.find((c: { id: string }) => c.id === "acme-pets").linked, true);
    await assert.rejects(step(A, `${CLIENT}/connected`, { token: "x" }, "stakwork", { name: `${CLIENT}/link` }), /not_asked/);

    // Their work goes over it, and Stakwork copies a work page of theirs from here.
    const published = await publishApp(A, "acme-lost", workPage("  lost-pets:\n    title: Lost pets"));
    assert.equal(published.ok, true, JSON.stringify(published));
    assert.ok((await page("status")).skills.some((s: { name: string }) => s.name === "lost-pets"));
    const theirs = await S.strut.services.peers.fetch("acme-pets", "/apps");
    const names = ((await theirs.json()) as { apps: Array<{ name: string; admin?: boolean }> }).apps;
    assert.ok(names.some((a) => a.name === "acme-lost"), JSON.stringify(names.map((a) => a.name)));
    assert.equal(names.some((a) => a.admin), false, "never an admin's page");

    // Neither box's records hold a lasting token in the clear.
    const { renew_at, linked_at } = await node();
    assert.ok(Math.abs(renew_at - linked_at - 182.5 * DAY) < DAY, String(renew_at - linked_at));
    assert.ok(!/token|pass/.test(Object.keys(await node()).join()), Object.keys(await node()).join());

    // Not due, the check-in leaves it; due, it renews both sides, and the link works on.
    await checkIn();
    assert.equal((await node()).renew_at, renew_at);
    const [mine] = await nodes(A, CLIENT, "StakworkClientLink", { name: "stakwork" });
    await runSingleStep("graph/edit-node", A.strut.getRegistry(), A.strut.services, { config: { ref_id: mine.ref_id, node_data: { renew_at: Date.now() - 1 } }, literalConfig: true, package: CLIENT });
    await checkIn();
    assert.ok((await node()).renew_at > Date.now() + 180 * DAY);
    assert.equal((await link()).ok, true);
    assert.equal((await S.strut.services.peers.fetch("acme-pets", "/apps")).status, 200);

    // It lost its side and asks again: the same customer, never a second.
    await page("unlink");
    await connect();
    [r] = await requests();
    assert.equal((await staff("answer-connect", { id: r.id, approve: true })).customer.id, "acme-pets");
    assert.deepEqual((await staff("customers", {})).customers.map((c: { id: string }) => c.id).sort(), ["acme", "acme-pets"]);
    assert.equal((await link()).ok, true);
  });
});
