import { z, defineStep } from "strut";
import { asking, record } from "./_connect.js";
import { LINK, byName } from "./_graph.js";
import { PEER, STAKWORK, stakwork, whyOf } from "./_link.js";
import { adminOnly } from "./_page.js";

/**
 * The page (apps/link): whether the link to Stakwork's box works, and each
 * of this customer's skills there. Asks Stakwork's box at once, so what it
 * says about the link is now, beside what the last check-in found.
 */

export default defineStep({
  type: "stakwork/client/status",
  effect: "read",
  description: "Whether the link to Stakwork works, and each of this customer's skills there: whether Stakwork has it on, what it pays (`paySats`, for each page with `payPer: file`), and how many of its tasks wait for a worker, are in hand, and wait for this box's OK (`tasks`). For this box's admins.",
  input: z.object({}).passthrough(),
  output: z.any(),
  async run(_cfg, ctx) {
    adminOnly(ctx, "status");
    const kept = await byName(ctx, LINK, PEER);
    let theirs: Array<Record<string, any>> = [];
    let live: { ok: true } | { ok: false; error: string };
    try {
      const out = await stakwork(ctx, STAKWORK.skills, {});
      theirs = Array.isArray(out?.skills) ? out.skills : [];
      live = { ok: true };
    } catch (err) {
      live = { ok: false, error: whyOf(err) };
    }
    const skills = theirs
      .map((s) => ({
        name: String(s.name),
        ...(s.title ? { title: String(s.title) } : {}),
        workersStart: !!(s.workersStart ?? s.start),
        // Switched on at Stakwork: work an app declares arrives off, for Stakwork's staff to switch on.
        on: s.enabled !== false,
        // What it pays a worker, in sats: for each page (`payPer: file`) or each answer. Stakwork's to set.
        paySats: Number(s.paySats ?? 0),
        ...(s.payPer === "file" ? { payPer: "file" } : {}),
        // Voting/consensus rule (`copies`): how many workers vote, how many must agree, optional max attempts.
        ...(s.copies ? { copies: s.copies } : {}),
        // How many of its tasks wait for a worker, are in a worker's hands, and wait for this box's OK.
        ...(s.tasks ? { tasks: s.tasks } : {}),
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const k = kept?.properties ?? {};
    const url = typeof ctx?.services?.peers?.publicUrl === "function" ? ctx.services.peers.publicUrl() : undefined;
    const linked = live.ok || !!(await record(ctx));
    return {
      link: {
        ...live,
        ...(typeof k.checked_at === "number" ? { checkedAt: k.checked_at } : {}),
        ...(typeof k.ok_at === "number" ? { okAt: k.ok_at } : {}),
        ...(typeof k.error === "string" && k.error ? { lastError: k.error } : {}),
        // This box keeps a record for Stakwork's; without one, the page is Connect.
        linked,
        ...(!linked && asking(k) ? { askedAt: Number(k.asked_at) } : {}),
        ...(!linked && typeof k.refused_at === "number" ? { refused: true } : {}),
        // Where this box answers, as strut knows it.
        ...(typeof url === "string" && url ? { url } : {}),
      },
      skills,
    };
  },
});
