import { z, defineStep } from "strut";
import { LINK, byName, edit } from "./_graph.js";
import { PEER, clearIdentity } from "./_link.js";
import { adminOnly } from "./_page.js";

/**
 * Unlink this customer Stadeum from Stakwork: removes the `stakwork` peer
 * record and clears link metadata on `StakworkClientLink`.
 */
export default defineStep({
  type: "stakwork/client/unlink",
  effect: "write",
  description:
    "Disconnects this Stadeum from Stakwork: deletes peer `stakwork` and clears link metadata on `StakworkClientLink`. For this box's admins.",
  input: z.object({}).passthrough(),
  output: z.any(),
  async run(_cfg, ctx) {
    adminOnly(ctx, "unlink");
    const peers = ctx?.services?.peers;
    if (typeof peers?.delete !== "function") {
      throw new Error("no_peers: this server cannot manage peer links");
    }

    const peerDeleted = await peers.delete(PEER);
    clearIdentity();

    const node = await byName(ctx, LINK, PEER);
    if (node) {
      await edit(
        ctx,
        node.ref_id,
        {},
        ["customer_id", "stakwork_url", "linked_at", "ok", "ok_at", "error", "since", "checked_at"],
      );
    }

    return { ok: true, peerDeleted };
  },
});
