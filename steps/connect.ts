import { z, defineStep } from "strut";
import { ASK_DAYS, CONNECT, STAKWORK_URL, linkNode, peersOf, record } from "./_connect.js";
import { call, edit } from "./_graph.js";
import { ACCOUNT, CLIENT_APP } from "./_link.js";
import { adminOnly } from "./_page.js";

/** An admin here presses Connect: Stakwork is asked, and its staff answer (steps/_connect.ts). */
export default defineStep({
  type: "stakwork/client/connect",
  effect: "write",
  description: "Asks Stakwork to connect this Stadeum: { company, url } (`url`, where this Stadeum answers). Stakwork's staff approve it, and the page says so. For this box's admins.",
  input: z.object({
    company: z.string().trim().min(1).max(120),
    url: z.string().trim().min(1).max(500),
    // Stakwork's own box, but in a test.
    stakworkUrl: z.string().trim().url().optional(),
  }),
  output: z.object({ asked: z.literal(true) }),
  async run(cfg, ctx) {
    adminOnly(ctx, "connect");
    const peers = peersOf(ctx);
    if (await record(ctx)) throw new Error("connected: this Stadeum is connected to Stakwork already");
    const url = cfg.url.replace(/\/+$/, "");
    const stakworkUrl = cfg.stakworkUrl ?? STAKWORK_URL;
    const pass = await peers.mintAppToken({ actor: ACCOUNT, apps: [CLIENT_APP], days: ASK_DAYS });
    const out = await call(ctx, "remote/run-workflow", {
      url: stakworkUrl,
      workflow: CONNECT,
      input: { company: cfg.company, url, ...(ctx.actor ? { contact: ctx.actor.slice(0, 200) } : {}), pass: pass.token },
    });
    if (out?.status !== "success") throw new Error(out?.error?.message ?? "Stakwork did not take the request. Try again later");
    await edit(ctx, (await linkNode(ctx)).ref_id, { asked_at: Date.now(), stakwork_url: stakworkUrl, url }, ["refused_at"]);
    return { asked: true as const };
  },
});
