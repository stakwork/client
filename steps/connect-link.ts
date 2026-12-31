import { z, defineStep } from "strut";
import { LINK, byName, create, edit } from "./_graph.js";
import {
  ACCOUNT,
  CLIENT_APP,
  LINK_TOKEN_DAYS,
  PEER,
  STAKWORK,
  clearIdentity,
  normalizeHttpUrl,
  parseLinkCode,
  stakwork,
} from "./_link.js";
import { adminOnly } from "./_page.js";

const CLAIM_WORKFLOW = "stakwork/stakwork/claim-link";
const CLAIM_POLL_MS = 45_000;

interface HttpReply {
  status: number;
  ok: boolean;
  body: any;
}

async function httpJson(
  ctx: any,
  url: string,
  opts: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<HttpReply> {
  const http = ctx?.services?.http;
  if (typeof http !== "function") {
    throw new Error("no_http: this server has no HTTP capability");
  }
  const res = await http(url, {
    method: opts.method ?? "GET",
    ...(opts.body !== undefined ? { headers: { "content-type": "application/json" }, body: opts.body } : {}),
  });
  return { status: res.status, ok: res.ok, body: res.body };
}

function errorDetail(body: unknown, fallback: string): string {
  if (typeof body === "string" && body.trim()) return body.trim();
  if (body && typeof body === "object") {
    const rec = body as Record<string, unknown>;
    if (typeof rec.error === "string" && rec.error.trim()) return rec.error.trim();
    if (rec.error && typeof rec.error === "object" && typeof (rec.error as Record<string, unknown>).message === "string") {
      return String((rec.error as Record<string, unknown>).message);
    }
    if (typeof rec.message === "string" && rec.message.trim()) return rec.message.trim();
  }
  return fallback;
}

/**
 * Connect this customer Stadeum to Stakwork using a one-time pairing code:
 * 1. Parse `stakwork-link:<base64url(JSON)>` → `{ url, requestId, secret }`.
 * 2. Run Stakwork's public `claim-link` workflow to obtain a customer-scoped token.
 * 3. Save peer `stakwork`, mint a 365-day app-scoped token for `stakwork/client/link`,
 *    and complete the two-way handshake via `stakwork/stakwork/complete-link`.
 * 4. Record non-secret link metadata (`customer_id`, `stakwork_url`, `linked_at`) on `StakworkClientLink`.
 */
export default defineStep({
  type: "stakwork/client/connect-link",
  effect: "write",
  description:
    "Connects this Stadeum to Stakwork using a one-time `stakwork-link:...` code: claims the customer token, saves peer `stakwork`, mints a 365-day app-scoped token for `stakwork/client/link`, completes the handshake with Stakwork, and stores link metadata. For this box's admins.",
  input: z.object({
    code: z.string().trim().min(1, "Paste a one-time link code from Stakwork"),
    clientUrl: z.string().trim().optional(),
    stakworkUrl: z.string().trim().optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "connect-link");
    const peers = ctx?.services?.peers;
    if (typeof peers?.set !== "function" || typeof peers?.mintAppToken !== "function") {
      throw new Error("no_peers: this server cannot manage peer links");
    }

    const parsed = parseLinkCode(cfg.code);
    const stakworkUrl = normalizeHttpUrl(cfg.stakworkUrl || parsed.url, "Stakwork URL");
    const clientUrl = normalizeHttpUrl(cfg.clientUrl || peers.publicUrl?.(), "This Stadeum's URL");

    // 1. Launch Stakwork's public claim-link workflow.
    const wfPath = `/public/workflows/${encodeURIComponent(CLAIM_WORKFLOW)}`;
    const launch = await httpJson(ctx, `${stakworkUrl}${wfPath}/run`, {
      method: "POST",
      body: { input: { requestId: parsed.requestId, claimSecret: parsed.secret } },
    });
    if (!launch.ok || !launch.body?.runId || !launch.body?.token) {
      throw new Error(`claim_failed: ${errorDetail(launch.body, `Stakwork returned HTTP ${launch.status}`)}`);
    }

    // 2. Poll the public run until it finishes.
    const runUrl = `${stakworkUrl}${wfPath}/runs/${encodeURIComponent(String(launch.body.runId))}?wait=10&t=${encodeURIComponent(String(launch.body.token))}`;
    const deadline = Date.now() + CLAIM_POLL_MS;
    let runBody: any;
    for (;;) {
      const polled = await httpJson(ctx, runUrl, { method: "GET" });
      if (!polled.ok) {
        throw new Error(`claim_failed: ${errorDetail(polled.body, `polling claim-link returned HTTP ${polled.status}`)}`);
      }
      runBody = polled.body;
      const st = String(runBody?.status ?? "");
      if (st && st !== "running" && st !== "waiting") break;
      if (Date.now() >= deadline) {
        throw new Error("claim_timeout: Stakwork did not finish claiming the link code in time");
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    if (runBody?.status !== "success") {
      throw new Error(`claim_failed: ${errorDetail(runBody, `claim-link ended with status ${String(runBody?.status)}`)}`);
    }

    const out = runBody?.output ?? {};
    if (out.status === "expired") throw new Error("link_expired: this link code has expired");
    if (out.status === "rejected") {
      throw new Error(`link_rejected: ${typeof out.reason === "string" && out.reason ? out.reason : "link request was rejected"}`);
    }
    if (out.status === "pending") throw new Error("link_pending: this link request is still waiting for approval");
    if (out.status !== "approved" || typeof out.token !== "string" || !out.token || typeof out.customerId !== "string" || !out.customerId) {
      throw new Error("claim_failed: Stakwork did not return a valid link token");
    }

    const customerId = out.customerId;
    const effectiveStakworkUrl = stakworkUrl;

    // 3. Save peer `stakwork`, mint our 365-day app-scoped token, and complete the handshake.
    await peers.set({
      id: PEER,
      baseUrl: effectiveStakworkUrl,
      token: out.token,
      label: "Stakwork",
    });
    clearIdentity();

    let completed: any;
    try {
      const minted = await peers.mintAppToken({
        actor: ACCOUNT,
        apps: [CLIENT_APP],
        days: LINK_TOKEN_DAYS,
      });
      completed = await stakwork(ctx, STAKWORK.completeLink, {
        baseUrl: clientUrl,
        token: minted.token,
      });
    } catch (err) {
      // Avoid leaving a broken half-linked peer record if complete-link fails.
      if (typeof peers.delete === "function") await peers.delete(PEER).catch(() => {});
      clearIdentity();
      throw err;
    }

    // 4. Record non-secret metadata on StakworkClientLink.
    const now = Date.now();
    let node = await byName(ctx, LINK, PEER);
    if (!node) {
      await create(ctx, LINK, { name: PEER });
      node = await byName(ctx, LINK, PEER);
    }
    if (node) {
      await edit(
        ctx,
        node.ref_id,
        {
          customer_id: customerId,
          stakwork_url: effectiveStakworkUrl,
          linked_at: now,
          ok: true,
          ok_at: now,
          checked_at: now,
        },
        ["error"],
      );
    }

    return {
      ok: true,
      customerId,
      stakworkUrl: effectiveStakworkUrl,
      linkedAt: now,
      pinged: Boolean(completed?.pinged),
      ...(completed?.pingWarning ? { pingWarning: String(completed.pingWarning) } : {}),
    };
  },
});
