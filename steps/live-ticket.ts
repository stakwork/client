import { z, defineStep } from "strut";
import { ASK, find } from "./_graph.js";
import { Refused, STAKWORK, stakwork } from "./_link.js";

const WAIT_MAX_MS = 25_000;
const LOOK_MS = 1000;

/**
 * A paired device here (a robot) joins the worker who has its task now.
 *
 * A `human` step whose `show` names a `device` (a device paired with an app
 * here, `device/list`) is work done live on that device. The device calls
 * this as itself and gets the room of whoever at Stakwork has the task: a
 * ticket for that one turn. It calls again when a room closes, for the next
 * worker's, until the task ends. A device is only ever told of its own.
 */
export default defineStep({
  type: "stakwork/client/live-ticket",
  effect: "write",
  description:
    "For a paired device that a human step of this box names (`show.device`): the live room of the Stakwork worker who has its task now, { wait? }. " +
    "Answers { state: \"here\", url, path, token, expiresAt, by, video? }, { state: \"waiting\" } when `wait` ms passed with nobody at it, or { state: \"ended\" } when no task is open for it. Only the device itself may ask.",
  input: z.object({ wait: z.number().int().min(0).max(WAIT_MAX_MS).optional().describe("how long to wait for a worker, ms") }),
  output: z.any(),
  secretOutput: ["token", "video"],
  async run(cfg, ctx) {
    const actor = String((ctx as any)?.actor ?? "");
    if (!actor.startsWith("device:")) throw new Error("devices_only: a paired device asks for its own room");
    const deadline = Date.now() + (cfg.wait ?? 0);
    for (;;) {
      const asks = await find(ctx, ASK, { device: actor.slice("device:".length), status: { in: ["handing", "open"] } }, { orderBy: "made_at", desc: true, limit: 1 });
      const ask = asks[0];
      if (!ask) return { state: "ended" };
      const left = deadline - Date.now();
      if (ask.properties.task) {
        try {
          return await stakwork(ctx, STAKWORK.liveTicket, { task: ask.properties.task, wait: Math.max(0, left) });
        } catch (err) {
          // Closed there a moment before this box heard.
          if (err instanceof Refused && /unknown_task/.test(err.message)) return { state: "ended" };
          throw err;
        }
      }
      // Still being handed to Stakwork.
      if (left <= 0) return { state: "waiting" };
      await new Promise((r) => setTimeout(r, Math.min(LOOK_MS, left)));
    }
  },
});
