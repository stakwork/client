/**
 * The graph, through strut's own graph steps. A step of this package calls
 * them with its context, so strut holds each call to what the package may
 * read and write: the nodes of its private domain (strut.yaml, `private`).
 */

export const ASK = "StakworkClientAsk";
export const CHECK = "StakworkClientCheck";
export const START = "StakworkClientStart";
export const SKILL = "StakworkClientSkill";
export const LINK = "StakworkClientLink";
export const PRACTICE = "StakworkClientPractice";
export const JOURNEY = "StakworkClientJourney";

export interface Node {
  ref_id: string;
  node_type: string;
  name?: string;
  properties: Record<string, any>;
}

/** The workflow an accepted answer to a skill starts here: the one its work
 *  page names (steps/declare.ts), else one named on the Stakwork page before
 *  work pages named it. */
export function startOf(skill: Record<string, any> | undefined): string | undefined {
  for (const w of [skill?.declared_start, skill?.start]) if (typeof w === "string" && w) return w;
  return undefined;
}

/** The workflow that checks a skill's answers here, the same way. */
export function checkOf(skill: Record<string, any> | undefined): string | undefined {
  for (const w of [skill?.declared_check, skill?.check]) if (typeof w === "string" && w) return w;
  return undefined;
}

/** Run one of strut's steps with this step's context. A graph step answers
 *  a refusal as text: here that is a throw. */
export async function call(ctx: any, type: string, cfg: Record<string, unknown>): Promise<any> {
  const def = ctx?.registry?.[type];
  if (!def) throw new Error(`stakwork/client: the step ${type} is not on this strut server`);
  const out = await def.run(def.input.parse(cfg), ctx);
  if (typeof out === "string") throw new Error(out);
  return out;
}

/** The nodes of one type that match, oldest first unless `orderBy` says. */
export async function find(ctx: any, node_type: string, where: Record<string, unknown> = {}, opts: { orderBy?: string; desc?: boolean; limit?: number } = {}): Promise<Node[]> {
  const page = await call(ctx, "graph/find", { node_type, where, limit: opts.limit ?? 50, ...(opts.orderBy ? { orderBy: opts.orderBy } : {}), ...(opts.desc ? { desc: true } : {}) });
  return page.nodes as Node[];
}

/** The node of a type with this name, or undefined. */
export async function byName(ctx: any, node_type: string, name: string): Promise<Node | undefined> {
  return (await find(ctx, node_type, { name }, { limit: 1 }))[0];
}

/**
 * Make the node with this name, unless it is there. `made` says which: of
 * many creates of one name at once, exactly one makes it (strut's graph:
 * "one create wins"), and the others change nothing. This is how a thing is
 * held: whoever made it does it.
 */
export async function create(ctx: any, node_type: string, data: Record<string, unknown>): Promise<{ ref_id: string; made: boolean }> {
  const r = await call(ctx, "graph/create-node", { node_type, node_data: data });
  return { ref_id: r.ref_id as string, made: r.status === "Success" };
}

/** Set fields on a node, and take the ones in `unset` off it. */
export const edit = (ctx: any, ref_id: string, data: Record<string, unknown>, unset: string[] = []): Promise<unknown> =>
  call(ctx, "graph/edit-node", { ref_id, ...(Object.keys(data).length ? { node_data: data } : {}), ...(unset.length ? { properties_to_be_deleted: unset } : {}) });

/** Delete a node. */
export const remove = (ctx: any, ref_id: string): Promise<unknown> => call(ctx, "graph/delete-node", { ref_id });

/** JSON text kept on a node, read back; undefined when there is none. */
export const json = (text: unknown): any => {
  if (typeof text !== "string" || !text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
