import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";

/**
 * The page's work pages: each app of this box whose work Stakwork does, as
 * Stakwork's box serves it to its workers. Stakwork keeps a copy of the
 * page and serves that (stakwork/stakwork customers.md, The work page), so
 * what workers' calls on it did is counted there, never here: calls and
 * failures by step over the last day, and the warnings strut's app monitor
 * gave, each with what to fix. Beside each, the version live here, so the
 * page can say when the copy is older than this box's page; and when
 * Stakwork's box could not copy it, which version and why (`copyFailed`).
 */
type Mine = { version: string; createdAt?: string; versions?: Record<string, { createdAt?: string }> };

export default defineStep({
  type: "stakwork/client/work-pages",
  effect: "read",
  description:
    "Each work page of this box as Stakwork's box serves it to its workers: { pages: [{ app, title?, skills, copy?: { name, version, copiedAt }, usage?: { since?, lastCallAt?, hour, day, types, warnings }, copyFailed?: { version?, at, why }, here?: { version, publishedAt } }] }. " +
    "`copy` is Stakwork's copy (absent until it serves one) and `usage` what workers' calls on it did there: `hour` and `day` { calls, errors, bytes, ms }, `types` the last day by step, `warnings` each with `message` and `fix`. " +
      "`copyFailed` says Stakwork's box could not copy the page, so `copy` is missing or older: the version of this box's it tried, when (ms), and why. `here` is the version live on this box. For this box's admins.",
  input: z.object({}).passthrough(),
  output: z.any(),
  async run(_cfg, ctx) {
    adminOnly(ctx, "work-pages");
    const out = await stakwork(ctx, STAKWORK.workPages, {});
    const pages = Array.isArray(out?.pages) ? (out.pages as Array<Record<string, any>>) : [];
    const apps = ctx?.services?.apps;
    return {
      pages: await Promise.all(
        pages.map(async (p) => {
          const mine = (typeof apps?.get === "function" ? await apps.get(String(p.app)).catch(() => null) : null) as Mine | null;
          const at = mine ? Date.parse(mine.versions?.[mine.version]?.createdAt ?? mine.createdAt ?? "") : NaN;
          return mine ? { ...p, here: { version: mine.version, ...(Number.isFinite(at) ? { publishedAt: at } : {}) } } : p;
        }),
      ),
    };
  },
});
