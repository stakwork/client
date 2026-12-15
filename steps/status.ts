import { z, defineStep } from "strut";
import { LINK, SKILL, byName, find } from "./_graph.js";
import { PEER, STAKWORK, stakwork, whyOf } from "./_link.js";
import { adminOnly } from "./_page.js";

/**
 * The page (apps/link): whether the link to Stakwork's box works, and each
 * of this customer's skills there with its workflows here. Asks Stakwork's
 * box at once, so what it says about the link is now, beside what the last
 * check-in found.
 */
/** A skill's settings here name a workflow: its check, what an answer starts, or what its app declared. */
const namesWorkflow = (p: Record<string, unknown> | undefined): boolean =>
  !!p && ["check", "start", "declared_start"].some((k) => typeof p[k] === "string" && !!p[k]);

export default defineStep({
  type: "stakwork/client/status",
  effect: "read",
  description: "Whether the link to Stakwork works, and each of this customer's skills: whether Stakwork has it on, what it pays (`paySats`, for each page with `payPer: file`), how many of its tasks wait for a worker, are in hand, and wait for this box's OK (`tasks`), and the workflow that checks its answers here and the one an answer starts (named here, or by the app that declared it). One Stakwork no longer has is listed only while it names a workflow here. For this box's admins.",
  input: z.object({}).passthrough(),
  output: z.any(),
  async run(_cfg, ctx) {
    adminOnly(ctx, "status");
    const [kept, named] = await Promise.all([byName(ctx, LINK, PEER), find(ctx, SKILL, {}, { orderBy: "name", limit: 500 })]);
    let theirs: Array<Record<string, any>> = [];
    let live: { ok: true } | { ok: false; error: string };
    try {
      const out = await stakwork(ctx, STAKWORK.skills, {});
      theirs = Array.isArray(out?.skills) ? out.skills : [];
      live = { ok: true };
    } catch (err) {
      live = { ok: false, error: whyOf(err) };
    }
    const here = new Map(named.map((n) => [n.name!, n.properties]));
    // One Stakwork no longer has is listed only while it names a workflow here, so the page can say so;
    // with the link down, every one kept here is listed, since nothing says which are gone.
    const names = [...new Set([...theirs.map((s) => String(s.name)), ...here.keys()])]
      .sort()
      .filter((name) => !live.ok || theirs.some((x) => x.name === name) || namesWorkflow(here.get(name)));
    const skills = names.map((name) => {
      const s = theirs.find((x) => x.name === name);
      const p = here.get(name);
      return {
        name,
        ...(s?.title ? { title: String(s.title) } : {}),
        // Gone from Stakwork, or the link is down: only what is kept here.
        atStakwork: !!s,
        workersStart: !!(s?.workersStart ?? s?.start),
        // Switched on at Stakwork: work an app declares arrives off, for Stakwork's staff to switch on.
        on: s?.enabled !== false,
        // What it pays a worker, in sats: for each page (`payPer: file`) or each answer. Stakwork's to set.
        ...(s ? { paySats: Number(s.paySats ?? 0), ...(s.payPer === "file" ? { payPer: "file" } : {}) } : {}),
        // How many of its tasks wait for a worker, are in a worker's hands, and wait for this box's OK.
        ...(s?.tasks ? { tasks: s.tasks } : {}),
        check: typeof p?.check === "string" && p.check ? p.check : null,
        start: typeof p?.start === "string" && p.start ? p.start : null,
        // The workflow the app that declared it names; `start` comes first.
        declaredStart: typeof p?.declared_start === "string" && p.declared_start ? p.declared_start : null,
      };
    });
    const k = kept?.properties ?? {};
    return {
      link: {
        ...live,
        ...(typeof k.checked_at === "number" ? { checkedAt: k.checked_at } : {}),
        ...(typeof k.ok_at === "number" ? { okAt: k.ok_at } : {}),
        ...(typeof k.error === "string" && k.error ? { lastError: k.error } : {}),
      },
      skills,
    };
  },
});
