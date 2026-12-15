import { z, defineStep } from "strut";
import { CHECK, byName, edit, json } from "./_graph.js";
import { CHECK_WORKFLOW } from "./_asks.js";

/**
 * The first step of stakwork/client/check: this run becomes the check of
 * one answer, and reads what the skill's check workflow is given. That is
 * what the worker was shown, the answer, and its files as Stakwork lists
 * them (a step of the check brings the ones it wants into its run with
 * `stakwork/client/answer-files`).
 */
export default defineStep({
  type: "stakwork/client/checking",
  effect: "write",
  description:
    "Makes this run the check of one answer from Stakwork: { check }. Answers { workflow, subject }: the skill's check workflow and what it is given, { skill, task, show, answer, attachments }. " +
    "Only this package's own check workflow calls it.",
  input: z.object({ check: z.string().min(1) }),
  output: z.any(),
  async run(cfg, ctx) {
    if (ctx?.workflow !== CHECK_WORKFLOW) throw new Error("checking_refused: an answer is checked by its skill's check alone");
    const check = await byName(ctx, CHECK, cfg.check);
    const p = check?.properties;
    if (!check || !p || !["starting", "checking"].includes(p.status)) throw new Error("checking_refused: that answer is not waiting on a check");
    if (p.run_id && p.run_id !== ctx.runId && p.status === "checking") throw new Error("checking_refused: another run is checking that answer");
    await edit(ctx, check.ref_id, { status: "checking", run_id: ctx.runId });
    return {
      workflow: p.workflow,
      subject: {
        skill: p.skill,
        task: p.task,
        show: json(p.show) ?? null,
        answer: json(p.answer) ?? null,
        attachments: json(p.attachments) ?? [],
      },
    };
  },
});
