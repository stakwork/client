import { edit, type Node } from "./_graph.js";
import { Refused, STAKWORK, stakwork, whyOf } from "./_link.js";

/** Cancel an ask's task on Stakwork's box. A link that is down leaves it
 *  `cancelling`, for the check-in to try again; a task Stakwork's box
 *  already closed is let go. */
export async function cancelAt(ctx: any, ask: Node): Promise<boolean> {
  try {
    await stakwork(ctx, STAKWORK.cancelTask, { id: String(ask.properties.task) });
  } catch (err) {
    if (!(err instanceof Refused)) {
      await edit(ctx, ask.ref_id, { status: "cancelling", why: `the run was cancelled; Stakwork has not heard yet (${whyOf(err)})` });
      return false;
    }
  }
  await edit(ctx, ask.ref_id, { status: "ended", why: "task_cancelled: the run that asked was cancelled", settled_at: Date.now() });
  return true;
}
