/**
 * THE LINK to Stakwork's box. Stadeum links the two boxes both ways with
 * person tokens that open only the apps (customers.md, "Setting up a
 * customer"):
 *
 * - this box keeps its record for Stakwork's box as the peer `stakwork`,
 *   holding a token for this customer's account there;
 * - Stakwork's box holds a token for the account `stakwork` here, which
 *   calls this package's page (`stakwork/client/link`) and nothing else.
 *
 * Neither box holds a peer key, so neither can act as anyone else on the
 * other.
 *
 * A step here calls a step of Stakwork's customers' page the way a page's
 * host does, through `ctx.services.peers` (the token on file for the peer):
 * the app's file token from its files listing, the app's document read with
 * it (which carries the app's signed identity), then `step_run` on `/mcp`
 * with that identity, for the app's active version. Strut has no shorter
 * door for a step. The identity holds for one version of the app, so it is
 * kept for a while and read again when a call is refused (a package update
 * publishes a new version).
 */

/** This box's record for Stakwork's box. */
export const PEER = "stakwork";
/** Stakwork's account on this box: the one that tells it of a change. */
export const ACCOUNT = "stakwork";
/** This package's link page: the only app Stakwork's token can open here. */
export const CLIENT_APP = "stakwork/client/link";
/** The page on Stakwork's box whose steps answer a customer. */
export const STAKWORK_APP = "stakwork/stakwork/customer";
/** Prefix for one-time pairing codes issued by Stakwork. */
export const LINK_CODE_PREFIX = "stakwork-link:";
/** Lifetime in days for minted app-scoped peer tokens. */
export const LINK_TOKEN_DAYS = 365;
/** Stakwork's steps, by their full types. */
export const STAKWORK = {
  declareWork: "stakwork/stakwork/declare-work",
  handOut: "stakwork/stakwork/hand-out",
  changed: "stakwork/stakwork/changed",
  cancelTask: "stakwork/stakwork/cancel-task",
  review: "stakwork/stakwork/review",
  taskFile: "stakwork/stakwork/task-file",
  skills: "stakwork/stakwork/skills",
  setWork: "stakwork/stakwork/set-work",
  tasks: "stakwork/stakwork/tasks",
  task: "stakwork/stakwork/task",
  spent: "stakwork/stakwork/spent",
  workPages: "stakwork/stakwork/work-pages",
  completeLink: "stakwork/stakwork/complete-link",
  rotateLink: "stakwork/stakwork/rotate-link",
} as const;

/** strut's tool for a page's step: `step_run` (strut's src/apps/tools.ts). */
const STEP_RUN = "step_run";
/** How long an app's identity is kept before it is read again. */
const IDENTITY_MS = 5 * 60_000;
const identities = new Map<string, { identity: string; at: number }>();

/** A refusal from Stakwork's box, as its step said it: the reason a run's
 *  step fails with. */
export class Refused extends Error {}

function peersOf(ctx: any): { fetch(id: string, path: string, init?: RequestInit): Promise<Response> } {
  const peers = ctx?.services?.peers;
  if (!peers?.fetch) throw new Error("no_link: this server reaches no peers");
  return peers;
}

/** The app's identity as kept, while it is fresh enough. */
function keptIdentity(peer: string, app: string): string | undefined {
  const kept = identities.get(`${peer}\0${app}`);
  return kept && Date.now() - kept.at < IDENTITY_MS ? kept.identity : undefined;
}

/** The app's signed identity for its active version: the version from the
 *  peer's app list, its file token, then its document. */
async function identityOf(ctx: any, peer: string, app: string): Promise<string> {
  const key = `${peer}\0${app}`;
  const peers = peersOf(ctx);
  const apps = await peers.fetch(peer, "/apps");
  if (!apps.ok) throw new Error(`no_link: the apps on ${peer}: ${apps.status} ${(await apps.text()).slice(0, 300)}`);
  const listed = ((await apps.json()) as { apps?: Array<{ name: string; activeVersion?: string }> }).apps?.find((a) => a.name === app);
  if (!listed) throw new Error(`no_link: ${peer} shows no app ${app} to this box`);
  const base = `/apps/${encodeURIComponent(app)}/${encodeURIComponent(listed.activeVersion ?? "v1")}/files`;
  const listing = await peers.fetch(peer, base);
  if (!listing.ok) throw new Error(`no_link: ${app} on ${peer}: ${listing.status} ${(await listing.text()).slice(0, 300)}`);
  const { token } = (await listing.json()) as { token?: string };
  if (!token) throw new Error(`no_link: ${app} on ${peer} gave no file token`);
  const doc = await peers.fetch(peer, `${base}/dist/index.html?t=${encodeURIComponent(token)}`);
  const html = await doc.text();
  const identity = /name="strut-app-token" content="([^"]+)"/.exec(html)?.[1];
  if (!identity) throw new Error(`no_link: ${app} on ${peer} has no identity in its page (${doc.status})`);
  identities.set(key, { identity, at: Date.now() });
  return identity;
}

/** One `step_run` with an identity: the step's output, or a throw. */
async function stepRun(ctx: any, peer: string, identity: string, type: string, config: Record<string, unknown>): Promise<{ ok: true; out: unknown } | { ok: false; refused: string } | { ok: false; status: number; text: string }> {
  const res = await peersOf(ctx).fetch(peer, "/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: STEP_RUN, arguments: { app: identity, type, config } } }),
  });
  const text = await res.text();
  if (res.status !== 200) return { ok: false, status: res.status, text };
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  const msg = JSON.parse(line ? line.slice(6) : text);
  if (msg.error) return { ok: false, status: 200, text: JSON.stringify(msg.error) };
  const body = msg.result?.content?.[0]?.text ?? "null";
  if (msg.result?.isError) return { ok: false, refused: body };
  return { ok: true, out: JSON.parse(body) };
}

/**
 * Call a step of an app on a peer, as the account its token names there.
 * Throws `Refused` with the step's own words when the step refused, and a
 * plain error when the link failed.
 */
export async function callApp(ctx: any, peer: string, app: string, type: string, config: Record<string, unknown>): Promise<any> {
  const kept = keptIdentity(peer, app);
  let r = await stepRun(ctx, peer, kept ?? (await identityOf(ctx, peer, app)), type, config);
  // A kept identity may be an older version's: read it again, once.
  if (!r.ok && kept) r = await stepRun(ctx, peer, await identityOf(ctx, peer, app), type, config);
  if (r.ok) return r.out;
  if ("refused" in r) throw new Refused(r.refused);
  throw new Error(`no_link: ${type} on ${peer}: ${r.status} ${r.text.slice(0, 300)}`);
}

/** A step of Stakwork's customers' page. */
export const stakwork = (ctx: any, type: string, config: Record<string, unknown>): Promise<any> => callApp(ctx, PEER, STAKWORK_APP, type, config);

/** A path on Stakwork's box read through the link: a file link it handed
 *  out (`/public/files/…`, which opens to whoever holds it). */
export const fetchStakwork = (ctx: any, path: string): Promise<Response> => peersOf(ctx).fetch(PEER, path);

/** The words of a failure, for a person: a refusal's own, else the error's. */
export const whyOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Drop any cached app identity for `peer` (e.g. after linking, rotating, or unlinking). */
export function clearIdentity(peer = PEER, app = STAKWORK_APP): void {
  identities.delete(`${peer}\0${app}`);
}

/** Parse a `stakwork-link:<base64url(JSON)>` one-time pairing code. */
export function parseLinkCode(raw: string): { url: string; requestId: string; secret: string } {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(LINK_CODE_PREFIX)) {
    throw new Error(`invalid_code: link code must start with "${LINK_CODE_PREFIX}"`);
  }
  const encoded = trimmed.slice(LINK_CODE_PREFIX.length).trim();
  if (!encoded) throw new Error("invalid_code: link code is empty");
  let parsed: unknown;
  try {
    const json = Buffer.from(encoded, "base64url").toString("utf8");
    parsed = JSON.parse(json);
  } catch {
    throw new Error("invalid_code: link code is malformed");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("invalid_code: link code payload is malformed");
  }
  const rec = parsed as Record<string, unknown>;
  const requestId = typeof rec.requestId === "string" ? rec.requestId.trim() : "";
  const secret = typeof rec.secret === "string" ? rec.secret.trim() : "";
  const url = typeof rec.url === "string" ? rec.url.trim().replace(/\/+$/, "") : "";
  if (!requestId || !secret) {
    throw new Error("invalid_code: link code is missing requestId or secret");
  }
  return { url, requestId, secret };
}

/** Normalize and validate an http(s) base URL, stripping trailing slashes. */
export function normalizeHttpUrl(raw: string | undefined, label: string): string {
  const trimmed = (raw ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) throw new Error(`invalid_url: ${label} is required`);
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`invalid_url: ${label} must be a valid http(s) URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`invalid_url: ${label} must start with http:// or https://`);
  }
  return trimmed;
}
