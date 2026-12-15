/**
 * FILES, both ways across the link. Stakwork's box never reads this box's
 * runs, so a task's files travel with it, and an answer's files are brought
 * back into the run here.
 *
 * - A `human` step names the files its worker may open as paths under its
 *   run's artifacts, where `*` and `?` match within one folder. They are
 *   read when the task is handed out and sent with it, as Stakwork keeps a
 *   test's files.
 * - An answer's files are read from Stakwork's box (its `task-file`) and
 *   saved in the run's artifacts as `tasks/<task>/<path>`, as Stakwork's
 *   own package saves them, where the `human` step's output names them.
 */
import { fileResult } from "strut";
import { PEER, STAKWORK, stakwork } from "./_link.js";

/** The most files a task names (strut's FILES_MAX for the human step). */
export const FILES_MAX = 200;

/** A file as Stakwork's box lists it with an answer. */
export interface Listed {
  name: string;
  mediaType: string;
  size?: number;
  path: string;
}

/** A file saved in a run here: what the `human` step's output names. */
export interface Saved {
  name: string;
  mediaType: string;
  size: number;
  path: string;
}

const isPattern = (entry: string): boolean => /[*?]/.test(entry);

function segmentRe(seg: string): RegExp {
  const body = seg.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${body}$`, "s");
}

function artifactsOf(ctx: any): any {
  const artifacts = ctx?.services?.artifacts;
  if (!artifacts) throw new Error("task_files: this server keeps no run files");
  return artifacts;
}

/** The `human` step's `files`, each path checked and each pattern expanded
 *  over the run's artifacts, every file once. A path that is no file, or a
 *  pattern that matches none, fails the step. */
export async function resolveFiles(ctx: any, runId: string, entries: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  let all: string[] | undefined;
  for (const entry of entries) {
    const segs = entry.split("/");
    if (!entry || entry.startsWith("/") || entry.includes("\\") || entry.includes("\0") || segs.some((s) => s === "" || s === "." || s === "..")) {
      throw new Error(`task_files: not a path under the run's artifacts: ${JSON.stringify(entry)}`);
    }
    all ??= (await artifactsOf(ctx).list(runId)) as string[];
    const matched = isPattern(entry)
      ? all
          .filter((path) => {
            const names = path.split("/");
            const res = segs.map((s) => (isPattern(s) ? segmentRe(s) : null));
            return names.length === segs.length && names.every((name, i) => (res[i] ? res[i]!.test(name) && (!name.startsWith(".") || segs[i]!.startsWith(".")) : name === segs[i]));
          })
          .sort()
      : all.includes(entry)
        ? [entry]
        : [];
    if (!matched.length) throw new Error(`task_file_missing: ${isPattern(entry) ? "no file under the run's artifacts matches" : "no file under the run's artifacts at"} ${JSON.stringify(entry)}`);
    for (const rel of matched) {
      if (!seen.has(rel)) out.push(rel);
      seen.add(rel);
    }
  }
  if (out.length > FILES_MAX) throw new Error(`task_files: the files come to ${out.length}; a task names at most ${FILES_MAX}`);
  return out;
}

/** The run's files, as a task carries them to Stakwork's box. */
export async function sendable(ctx: any, runId: string, paths: readonly string[]): Promise<Array<{ name: string; mediaType: string; data: string }>> {
  const artifacts = artifactsOf(ctx);
  const out: Array<{ name: string; mediaType: string; data: string }> = [];
  for (const path of paths) {
    const bytes = (await artifacts.read(runId, path)) as Uint8Array;
    const { mediaType } = fileResult(path, bytes) as { mediaType: string };
    out.push({ name: path, mediaType, data: Buffer.from(bytes).toString("base64") });
  }
  return out;
}

/** One of an answer's files, read from Stakwork's box: in the step's
 *  answer, or past its 10 MB through a link to that one file. */
export async function fetchAnswerFile(ctx: any, task: string, path: string): Promise<{ mediaType: string; bytes: Uint8Array }> {
  const file = (await stakwork(ctx, STAKWORK.taskFile, { task, path })) as { mediaType?: string; text?: string; base64?: string; truncated?: boolean };
  const mediaType = file.mediaType ?? "application/octet-stream";
  if (!file.truncated) {
    const bytes = typeof file.base64 === "string" ? new Uint8Array(Buffer.from(file.base64, "base64")) : new TextEncoder().encode(String(file.text ?? ""));
    return { mediaType, bytes };
  }
  const { url } = (await stakwork(ctx, STAKWORK.taskFile, { task, path, link: true })) as { url?: string };
  if (!url) throw new Error(`no_file: Stakwork's box gave no link to ${JSON.stringify(path)}`);
  const res = await ctx.services.peers.fetch(PEER, url);
  if (!res.ok) throw new Error(`no_file: ${JSON.stringify(path)} from Stakwork's box: ${res.status}`);
  return { mediaType: res.headers.get("content-type")?.split(";")[0] || mediaType, bytes: new Uint8Array(await res.arrayBuffer()) };
}

/** Where an answer's file is kept in a run here: `tasks/<task>/` and its
 *  path within the answer, as Stakwork's own package keeps it in a run. */
export function savedPath(task: string, listed: Listed): string {
  const own = `tasks/${task}/`;
  const rel = listed.path.startsWith(own) ? listed.path.slice(own.length) : listed.path;
  const safe = rel.split("/").filter((s) => s && s !== "." && s !== "..").join("/");
  return `${own}${safe || listed.name.replace(/[/\\]/g, "_")}`;
}

/** Bring an answer's files into a run here: each read from Stakwork's box
 *  and saved at its own path, so doing it again writes the same files. */
export async function saveAnswerFiles(ctx: any, runId: string, task: string, listed: readonly Listed[]): Promise<Saved[]> {
  const artifacts = artifactsOf(ctx);
  const out: Saved[] = [];
  for (const f of listed) {
    const { mediaType, bytes } = await fetchAnswerFile(ctx, task, f.path);
    const path = savedPath(task, f);
    await artifacts.write(runId, path, bytes);
    out.push({ name: f.name, mediaType: f.mediaType || mediaType, size: bytes.length, path });
  }
  return out;
}
