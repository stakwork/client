/** The page's steps answer this box's admins alone: the people who set up
 *  the link and name its workflows. */
export function adminOnly(ctx: any, step: string): void {
  if (ctx?.app?.admin !== true) throw new Error(`admin_only: ${step} is for this box's admins`);
}

/** Does a workflow by this name exist here? Undefined when this server
 *  cannot say. */
export async function workflowThere(ctx: any, name: string): Promise<boolean | undefined> {
  const authoring = ctx?.services?.authoring;
  if (!authoring?.getWorkflow) return undefined;
  const got = (await authoring.getWorkflow(name).catch(() => null)) as { error?: string } | null;
  return !!got && !got.error;
}
