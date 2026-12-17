import { z, defineStep } from "strut";
import { STAKWORK, fetchStakwork, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";
import { tryFile, tryOf } from "./_practice.js";

/** The most bytes a small copy is: a picture's is at most 360 px on its longest side. */
const SMALL_MAX = 2 * 1024 * 1024;

/**
 * The page opens one file of a task on Stakwork's box: a page a worker
 * saved or sent, or one the task showed. `small`: a picture's small copy,
 * at most 360 px on its longest side, as a page's grid of thumbnails draws
 * it. Stakwork's box hands a link to the file and its small copy; the copy
 * is read through the link, so fifty thumbnails are never fifty full pages.
 * A file of a try is read here, whole.
 */
export default defineStep({
  type: "stakwork/client/task-file",
  effect: "read",
  description:
    "One file of this customer's task on Stakwork's box, { task, path, small? }: { path, mediaType, bytes, text } for a text file, { …, base64 } for anything else (truncated: true over 10 MB). " +
    "`small: true`: a picture's small copy instead, at most 360 px on its longest side ({ path, mediaType, base64, small: true }); the file itself where Stakwork's box has no small copy of it. For this box's admins.",
  input: z.object({ task: z.string().min(1), path: z.string().min(1), small: z.boolean().optional() }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "task-file");
    const tried = await tryOf(ctx, cfg.task);
    if (tried) return tryFile(ctx, tried, cfg.path);
    if (cfg.small) {
      const linked = (await stakwork(ctx, STAKWORK.taskFile, { task: cfg.task, path: cfg.path, link: true })) as { small?: string; mediaType?: string };
      if (typeof linked?.small === "string" && linked.small.startsWith("/")) {
        const res = await fetchStakwork(ctx, linked.small);
        const bytes = res.ok ? new Uint8Array(await res.arrayBuffer()) : undefined;
        if (bytes && bytes.length <= SMALL_MAX) {
          const mediaType = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
          return { path: cfg.path, mediaType, base64: Buffer.from(bytes).toString("base64"), small: true };
        }
      }
    }
    return stakwork(ctx, STAKWORK.taskFile, { task: cfg.task, path: cfg.path });
  },
});
