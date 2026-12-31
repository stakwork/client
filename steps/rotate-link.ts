import { z, defineStep } from "strut";
import { LINK, byName, edit } from "./_graph.js";
import {
  ACCOUNT,
  CLIENT_APP,
  LINK_TOKEN_DAYS,
  PEER,
  STAKWORK,
  clearIdentity,
  normalizeHttpUrl,
  stakwork,
} from "./_link.js";
import { adminOnly } from "./_page.js";

/**
 * Rotate both app-scoped link tokens over the existing authenticated link:
 * mints a fresh 365-day token for `stakwork/client/link`, sends it to
 * Stakwork's `rotate-link`, and updates peer `stakwork` with the fresh
 * Stakwork token returned.
 */
export default defineStep({
  type: "stakwork/client/rotate-link",
  effect: "write",
  description:
    "Rotates both link tokens without downtime: mints a fresh 365-day app-scoped token for `stakwork/client/link`, calls `stakwork/stakwork/rotate-link`, and updates peer `stakwork` with the fresh Stakwork token. For this box's admins.",
  input: z.object({
    clientUrl: z.string().trim().optional(),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "rotate-link");
    const peers = ctx?.services?.peers;
    if (
      typeof peers?.set !== "function" ||
      typeof peers?.mintAppToken !== "function" ||
      typeof peers?.list !== "function"
    ) {
      throw new Error("no_peers: this server cannot manage peer links");
    }

    const listed = (await peers.list()) as Array<{ id: string; baseUrl: string; label?: string }>;
    const existing = listed.find((p) => p.id === PEER);
    if (!existing) throw new Error("no_link: this Stadeum is not linked to Stakwork");

    const clientUrl = normalizeHttpUrl(cfg.clientUrl || peers.publicUrl?.(), "This Stadeum's URL");

    const minted = await peers.mintAppToken({
      actor: ACCOUNT,
      apps: [CLIENT_APP],
      days: LINK_TOKEN_DAYS,
    });

    const rotated = await stakwork(ctx, STAKWORK.rotateLink, {
      baseUrl: clientUrl,
      token: minted.token,
    });
    if (typeof rotated?.token !== "string" || !rotated.token) {
      throw new Error("rotate_failed: Stakwork did not return a fresh link token");
    }

    await peers.set({
      id: PEER,
      baseUrl: existing.baseUrl,
      token: rotated.token,
      ...(existing.label ? { label: existing.label } : {}),
    });
    clearIdentity();

    const now = Date.now();
    const node = await byName(ctx, LINK, PEER);
    if (node) {
      await edit(ctx, node.ref_id, { ok: true, ok_at: now, checked_at: now }, ["error"]);
    }

    return {
      ok: true,
      ...(typeof rotated.exp === "number" ? { exp: rotated.exp } : {}),
    };
  },
});
