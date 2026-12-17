/**
 * A JOURNEY'S COPY (strut's src/journeys/package-seed.ts, `provides.journey`
 * in strut.yaml): strut plays a page's journeys on a throwaway copy of this
 * box, with this package installed there from this box's own release, and
 * no link to Stakwork's box. `journey-read` reads each kind of work's
 * workflows here off this box; `journey-seed` sets them up on the copy and
 * lets the journey's people try the work there (steps/_practice.ts).
 */
import { RUN_STEP_FLOW, workflowOf } from "strut";

/** A kind of work as a copy takes it: what a page declares, and its workflows here. */
export interface KindSetup {
  name: string;
  declared_app?: string;
  declared_task?: string;
  declared_start?: string;
  declared_check?: string;
  check?: string;
  start?: string;
}

/** The fields of a skill's node (graph/StakworkClientSkill.yaml) a copy takes. */
export const KIND_FIELDS = ["declared_app", "declared_task", "declared_start", "declared_check", "check", "start"] as const;

/** Strut's own call, never a page's, a person's or a run's (as `declare`). */
export function strutOnly(ctx: any, step: string): void {
  if (ctx?.app || ctx?.actor || ctx?.nested || workflowOf(ctx) !== RUN_STEP_FLOW) throw new Error(`strut_only: ${step} is strut's own call, for a journey's copy`);
}
