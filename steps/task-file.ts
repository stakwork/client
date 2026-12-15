import { z, defineStep } from "strut";
import { STAKWORK, stakwork } from "./_link.js";
import { adminOnly } from "./_page.js";

/** The page opens one file of a task on Stakwork's box: a page a worker
 *  saved or sent, or one the task showed. */
export default defineStep({
  type: "stakwork/client/task-file",
  effect: "read",
  description: "One file of this customer's task on Stakwork's box, { task, path }: { path, mediaType, bytes, text } for a text file, { …, base64 } for anything else (truncated: true over 10 MB). For this box's admins.",
  input: z.object({ task: z.string().min(1), path: z.string().min(1) }),
  output: z.any(),
  async run(cfg, ctx) {
    adminOnly(ctx, "task-file");
    return stakwork(ctx, STAKWORK.taskFile, { task: cfg.task, path: cfg.path });
  },
});
