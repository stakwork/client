import { z, defineStep } from "strut";
import { peersOf } from "./_connect.js";
import { LINK, byName, edit } from "./_graph.js";
import { PEER, clearIdentity } from "./_link.js";
import { adminOnly } from "./_page.js";

/** An admin here disconnects this box from Stakwork, or stops asking to connect. */
export default defineStep({
  type: "stakwork/client/unlink",
  effect: "write",
  description: "Disconnects this Stadeum from Stakwork, or takes back a request to connect that Stakwork has not answered. For this box's admins.",
  input: z.object({}).passthrough(),
  output: z.object({ ok: z.literal(true) }),
  async run(_cfg, ctx) {
    adminOnly(ctx, "unlink");
    await peersOf(ctx).delete(PEER);
    clearIdentity();
    const link = await byName(ctx, LINK, PEER);
    if (link) await edit(ctx, link.ref_id, {}, ["asked_at", "refused_at", "stakwork_url", "url", "linked_at", "renew_at", "since", "ok", "ok_at", "error", "checked_at"]);
    return { ok: true as const };
  },
});
