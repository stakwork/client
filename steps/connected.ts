import { z, defineStep } from "strut";
import { asking, linkNode, peersOf, renew, renewAt } from "./_connect.js";
import { edit } from "./_graph.js";
import { ACCOUNT, PEER, clearIdentity } from "./_link.js";

/**
 * Stakwork's staff answered this box's request (steps/_connect.ts): with a
 * token for their door, good for ten minutes, or no. It answers Stakwork's
 * account here alone, and only while an admin here is asking; the address
 * the token goes to is the one that admin's request went to, never one the
 * call names.
 */
export default defineStep({
  type: "stakwork/client/connected",
  effect: "write",
  description: "Stakwork's answer to this Stadeum's request to connect: { token }, or { refused: true }. Only Stakwork's account calls it.",
  input: z.object({ token: z.string().min(1).max(4096).optional(), refused: z.literal(true).optional() }),
  output: z.object({ ok: z.literal(true) }),
  async run(cfg, ctx) {
    if (ctx.actor !== ACCOUNT) throw new Error(`not_stakwork: only Stakwork's account (${ACCOUNT}) answers this box's request`);
    const link = await linkNode(ctx);
    const p = link.properties;
    if (!asking(p)) throw new Error("not_asked: nobody at this Stadeum is asking to connect to Stakwork");
    const now = Date.now();
    if (!cfg.token) {
      if (!cfg.refused) throw new Error("bad_request: a token, or refused: true");
      await edit(ctx, link.ref_id, { refused_at: now }, ["asked_at"]);
      return { ok: true as const };
    }
    const peers = peersOf(ctx);
    await peers.set({ id: PEER, baseUrl: String(p.stakwork_url), token: cfg.token, label: "Stakwork" });
    clearIdentity();
    try {
      await renew(ctx, String(p.url));
    } catch (err) {
      // Not half a link: still asking, for Stakwork's staff to try again.
      await peers.delete(PEER);
      throw err;
    }
    await edit(ctx, link.ref_id, { linked_at: now, renew_at: renewAt(now), ok: true, ok_at: now, checked_at: now }, ["asked_at", "refused_at", "error"]);
    return { ok: true as const };
  },
});
