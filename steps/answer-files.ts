import { z, defineStep } from "strut";
import { CHECK, find, json } from "./_graph.js";
import { CHECK_WORKFLOW } from "./_asks.js";
import { saveAnswerFiles, type Listed, type Saved } from "./_files.js";
import { copyPracticeFiles } from "./_practice.js";

const MOST = 50;

/**
 * Inside a skill's check: brings files of the answer under check from
 * Stakwork's box (or, for a try of this box's own work, from here) into
 * this run, so a later step can use them (an `agent`
 * step is handed them with `attachments`). Only the ones asked for, so a
 * check that reads the title page of a scanned book reads one page. The
 * same step as Stakwork's own judges have, so a check reads alike there.
 */
export default defineStep({
  type: "stakwork/client/answer-files",
  effect: "write",
  description:
    `For a step of a skill's check: copies files of the answer this run is checking into this run's own files. { first: n } takes the first n in the answer's order (10 when nothing is said), { paths: [...] } the ones named; at most ${MOST} a call. ` +
    "Answers { attachments: [{ name, mediaType, size, path }] }, the shape an agent step's `attachments` takes. Refused anywhere but inside a check's run.",
  input: z.object({
    first: z.coerce.number().int().min(1).max(MOST).optional().describe("the first n files of the answer, in order"),
    paths: z.array(z.string()).max(MOST).optional().describe("the files named, as the answer lists them"),
  }),
  output: z.any(),
  async run(cfg, ctx) {
    const check = ctx?.workflow === CHECK_WORKFLOW ? (await find(ctx, CHECK, { run_id: ctx.runId, status: "checking" }, { limit: 1 }))[0] : undefined;
    if (!check) throw new Error("not_checking: this run is not checking an answer (answer-files is for a step of a skill's check)");
    const all = (json(check.properties.attachments) ?? []) as Listed[];
    const picked = cfg.paths?.length ? cfg.paths.map((p) => all.find((f) => f.path === p) ?? (() => { throw new Error(`no_file: ${JSON.stringify(p)} is not a file of this answer`); })()) : all.slice(0, cfg.first ?? 10);
    // A try of this box's own work (steps/_practice.ts): its files are here already.
    if (check.properties.practice === true) return { attachments: await copyPracticeFiles(ctx, String(check.properties.task), ctx.runId, picked as Saved[]) };
    return { attachments: await saveAnswerFiles(ctx, ctx.runId, String(check.properties.task), picked) };
  },
});
