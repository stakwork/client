/**
 * CONNECTING a box fleet doesn't run (stakwork/stakwork `customers.md`, "A
 * box fleet doesn't run"). An admin here presses Connect and nothing else:
 *
 * 1. `connect` asks Stakwork, by its public workflow: this company, this
 *    box's address, and a pass, a token for Stakwork's account here that
 *    opens this package's page alone and lasts as long as the request waits.
 * 2. Stakwork's staff approve, and their box calls `connected` here with the
 *    pass. It brings a token for Stakwork's door good for ten minutes.
 * 3. `connected` makes the link with it at once (`renew`): this box's
 *    lasting token goes to Stakwork's `rotate-link`, which answers with
 *    theirs. Both last a year.
 *
 * A link made this way is renewed from here, by the check-in, halfway
 * through its year: nobody has to remember. Fleet renews the ones it made.
 */
import { LINK, byName, create, edit, type Node } from "./_graph.js";
import { ACCOUNT, PEER, STAKWORK, clearIdentity, stakwork } from "./_link.js";

/** Where Stakwork answers, and the public workflow a box asks with. */
export const STAKWORK_URL = "https://strut.stakwork.stadeum.ai";
export const CONNECT = "stakwork/stakwork/connect";

const DAY = 86_400_000;
/** How long a request waits, and its pass lasts: Stakwork's too (its steps/_requests.ts). */
export const ASK_DAYS = 30;
const LINK_DAYS = 365;

/** strut's peers, on a server that lets a package keep them. */
export function peersOf(ctx: any): any {
  const peers = ctx?.services?.peers;
  if (typeof peers?.set !== "function" || typeof peers?.mintAppToken !== "function") throw new Error("no_peers: this Stadeum is too old to connect to Stakwork. Update it first");
  return peers;
}

/** This box's record for Stakwork's: there is a link, working or not. */
export async function record(ctx: any): Promise<{ id: string; baseUrl: string } | undefined> {
  const listed = (await ctx?.services?.peers?.list?.().catch(() => [])) as Array<{ id: string; baseUrl: string }> | undefined;
  return listed?.find((p) => p.id === PEER);
}

/** The link's node, made the first time. */
export async function linkNode(ctx: any): Promise<Node> {
  const have = await byName(ctx, LINK, PEER);
  if (have) return have;
  await create(ctx, LINK, { name: PEER });
  const made = await byName(ctx, LINK, PEER);
  if (!made) throw new Error("stakwork/client: the link's record was not made");
  return made;
}

/** An admin here asked, and Stakwork has not answered. */
export const asking = (p: Record<string, any> | undefined, now = Date.now()): boolean => Number(p?.asked_at ?? 0) > now - ASK_DAYS * DAY;

/** Both boxes' lasting tokens, new: ours to Stakwork, and theirs kept here. */
export async function renew(ctx: any, url: string): Promise<void> {
  const peers = peersOf(ctx);
  const have = await record(ctx);
  if (!have) throw new Error("no_link: this Stadeum is not connected to Stakwork");
  const ours = await peers.mintAppToken({ actor: ACCOUNT, apps: true, days: LINK_DAYS });
  const theirs = await stakwork(ctx, STAKWORK.rotateLink, { baseUrl: url, token: ours.token });
  if (typeof theirs?.token !== "string" || !theirs.token) throw new Error("no_link: Stakwork answered without a token");
  await peers.set({ id: PEER, baseUrl: have.baseUrl, token: theirs.token, label: "Stakwork" });
  clearIdentity();
}

/** When a link made now is renewed. */
export const renewAt = (now = Date.now()): number => now + (LINK_DAYS / 2) * DAY;

/** Renew a link Connect made, once it is due; one that could not be is tried again in a day. */
export async function renewIfDue(ctx: any): Promise<void> {
  const link = await byName(ctx, LINK, PEER);
  const { renew_at, url } = link?.properties ?? {};
  if (!link || typeof renew_at !== "number" || typeof url !== "string" || Date.now() < renew_at) return;
  try {
    await renew(ctx, url);
    await edit(ctx, link.ref_id, { renew_at: renewAt() });
  } catch (err) {
    await edit(ctx, link.ref_id, { renew_at: Date.now() + DAY });
    console.warn(`[stakwork/client] the link was not renewed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
