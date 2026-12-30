// What the page's screens share: the shapes Stakwork's box answers through
// this package's steps, and how a value reads. Copied from Stakwork's own
// admin page (stakwork/stakwork apps/admin/src/lib/view.ts), so the two
// read the same; a page cannot import across repositories.

/** The steps the page calls: this package's, which read Stakwork's box through the link. */
export const STEP = {
  status: "stakwork/client/status",
  setWork: "stakwork/client/set-work",
  tests: "stakwork/client/tests",
  test: "stakwork/client/test",
  saveTest: "stakwork/client/save-test",
  tasks: "stakwork/client/tasks",
  task: "stakwork/client/task",
  file: "stakwork/client/task-file",
  review: "stakwork/client/review",
  spent: "stakwork/client/spent",
  workPages: "stakwork/client/work-pages",
  // strut's own: a page's journeys, as claims, nothing played.
  claims: "app/claims",
  runTests: "stakwork/client/run-tests",
  testRun: "stakwork/client/test-run",
} as const;

/** How a run of a page's tests stands (`test-run`). */
export interface TestRun {
  status: string;
  passed?: number;
  failed?: number;
  notPlayed?: number;
  error?: string;
}

/** A page's tests as strut's `app/claims` answers them. */
export interface Claims {
  app: string;
  version?: string;
  journeys: Array<{ journey: string; claim: string; status: "supported" | "refuted" | "stale" | "unknown"; verdict?: string; at?: string }>;
}

/** How a test stands, in the page's words. */
export const testWords: Record<string, string> = { supported: "Passes", refuted: "Fails", stale: "Out of date", unknown: "Not run" };

export interface Status {
  link: { ok: boolean; error?: string; checkedAt?: number; okAt?: number; lastError?: string };
  skills: Skill[];
}
export interface TestRules {
  rate: number;
  newRate: number;
  newTasks: number;
  practice: number;
  qualify: number;
  window: number;
  minGraded: number;
  threshold: number;
}
export const TEST_DEFAULTS: Readonly<TestRules> = Object.freeze({
  rate: 0.05,
  newRate: 0.25,
  newTasks: 50,
  practice: 0,
  qualify: 10,
  window: 20,
  minGraded: 10,
  threshold: 0.8,
});
export interface TestItem {
  id: string;
  skill: string;
  practice: boolean;
  show: unknown;
  files: string[];
  expected: unknown;
  explain?: string;
  made: number;
  answered: number;
  right: number;
}
export interface TestTurn {
  id: string;
  worker: string;
  taken: number;
  status: string;
  ended?: number;
  answer?: unknown;
  passed?: boolean;
  why?: string;
}
export interface TestListResponse {
  tests: TestItem[];
  warnings?: string[];
}
export interface TestDetailResponse {
  test: TestItem;
  turns: TestTurn[];
}
export interface Skill {
  name: string;
  title?: string;
  on: boolean;
  workersStart: boolean;
  paySats?: number;
  payPer?: "file";
  keep?: boolean;
  answer?: Record<string, unknown>;
  tests?: TestRules;
  warnings?: string[];
  tasks?: { open: number; working: number; checking: number };
}
/** A file a worker sent or saved, as Stakwork's box lists it. */
export interface SentFile {
  name: string;
  mediaType: string;
  size?: number;
  path: string;
}
/** One file read through `task-file`: its text, or its bytes. */
export interface TaskFile {
  path: string;
  mediaType: string;
  text?: string;
  base64?: string;
  bytes?: number;
  truncated?: boolean;
  small?: boolean;
}
export interface Lease {
  id: string;
  worker: string;
  status: string;
  taken: number;
  ended?: number;
  handed?: number;
  answer?: unknown;
  attachments?: SentFile[];
  judged?: number;
  judgedBy?: string;
  why?: string;
  checking?: string;
}
export type State = "open" | "working" | "checking" | "returned" | "accepted" | "ended";
export interface Task {
  id: string;
  skill: string;
  state: State;
  show?: unknown;
  created: number;
  settledAt?: number;
  answer?: unknown;
  by?: string;
  why?: string;
  attachments?: SentFile[];
  leases: Lease[];
  run?: { workflow: string; runId: string };
  /** A try of a work page here by one of this box's admins: it never reached Stakwork, and its worker is Practice. */
  practice?: boolean;
}
export interface Check {
  status: string;
  ok?: boolean;
  why?: string;
  at: number;
}
export interface Spent {
  months: Array<{ month: string; msat: number; answers: number; skills: Array<{ skill: string; msat: number; answers: number }> }>;
  msat: number;
}

/** Calls and what they cost, as strut's app monitor counts them. */
export interface Totals {
  calls: number;
  errors: number;
  bytes: number;
  ms: number;
}
/** A warning strut's app monitor gave a page: what was seen, and what to fix. */
export interface PageWarning {
  kind: string;
  version: string;
  type?: string;
  window: string;
  peak: number;
  times: number;
  firstAt: string;
  lastAt: string;
  message: string;
  fix: string;
  example?: string;
  error?: string;
}
/** A work page of this box, as Stakwork's box serves it to its workers. */
export interface WorkPage {
  app: string;
  title?: string;
  skills: string[];
  copy?: { name: string; version: string; copiedAt: number };
  usage?: { since?: string; lastCallAt?: string; hour: Totals; day: Totals; types: Array<Totals & { type: string }>; warnings: PageWarning[] };
  here?: { version: string; publishedAt?: number };
  /** Stakwork's box could not copy it, so its copy is missing or older: the version here it tried, when, and why. */
  copyFailed?: { version?: string; at: number; why: string };
}

/** Why Stakwork's box could not copy a work page of this box, in this box's words, from the reason it gave. */
export function copyFailedText(why: string): string {
  const test = /(?:^|; )journeys\/[^:;]+: no app "([^"]+)"/.exec(why);
  if (test) return `its test names an app Stakwork doesn't have (${test[1]})`;
  const kit = /"([^"]+)" is not in the app kit/.exec(why);
  if (kit) return `its code imports ${kit[1]}, which Stakwork doesn't have`;
  if (/lists no app/.test(why)) return "the link doesn't share it with Stakwork";
  if (/answered 40[13]\b/.test(why)) return "this box refused Stakwork's link";
  if (/could not be reached|fetch failed|ECONNREFUSED|answered 5\d\d\b|^peer_unknown/.test(why)) return "Stakwork couldn't reach this box";
  if (/is an app of this box that no copy made/.test(why)) return "Stakwork has its own page by that name";
  const first = why.split("; ")[0]!.trim();
  return first.length > 160 ? `${first.slice(0, 159)}…` : first;
}

/** A step a work page calls, in words: one of Stakwork's worker steps by its job (`next`), any other by its name. */
export function stepText(type: string): string {
  return type.startsWith("stakwork/stakwork/") ? type.slice("stakwork/stakwork/".length) : type;
}

/** Where a task stands, in words. */
export const STATE_WORDS: Record<State, string> = {
  open: "Waiting for a worker",
  working: "In progress",
  checking: "To check",
  returned: "Sent back",
  accepted: "Accepted",
  ended: "Ended",
};

/** A file the page draws as a picture: an image's media type, or its extension. */
export function isPicture(path: string, mediaType?: string): boolean {
  return mediaType ? mediaType.startsWith("image/") : /\.(png|jpe?g|gif|webp|avif)$/i.test(path);
}

/** How many pages, in words: `5 pages`. */
export function pagesText(n: number): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? "page" : "pages"}`;
}

/** A key as a label: `posted_by` → "Posted by". */
export function labelOf(key: string): string {
  const words = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** An answer's plain fields with a value, as label and text. */
export function answerFields(answer: unknown): Array<[string, string]> {
  if (!answer || typeof answer !== "object" || Array.isArray(answer)) return [];
  const out: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(answer as Record<string, unknown>)) {
    if (typeof v === "string" ? v.trim() : typeof v === "number" || typeof v === "boolean") out.push([k, typeof v === "boolean" ? (v ? "Yes" : "No") : String(v)]);
  }
  return out;
}

/** Whether an answer holds anything worth showing: a value, or something nested. */
export function hasAnswer(answer: unknown): boolean {
  if (answer === undefined || answer === null) return false;
  if (typeof answer !== "object") return String(answer).trim() !== "";
  if (Array.isArray(answer)) return answer.length > 0;
  return Object.values(answer as Record<string, unknown>).some((v) => v !== null && v !== undefined && (typeof v !== "string" || v.trim() !== "") && (typeof v !== "object" || hasAnswer(v)));
}

/** Whether an answer has a value deeper than a line: a list, a group. */
export function nestedAnswer(answer: unknown): boolean {
  if (!answer || typeof answer !== "object") return false;
  if (Array.isArray(answer)) return true;
  return Object.values(answer as Record<string, unknown>).some((v) => v !== null && typeof v === "object" && hasAnswer(v));
}

/** A moment, short: today's as a time, another day's as a date and time. */
export function fmtWhen(at: number, now = Date.now()): string {
  const d = new Date(at);
  const same = new Date(now).toDateString() === d.toDateString();
  return same ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** An amount in sats, from msat. */
export function fmtSats(msat: number): string {
  const sats = msat / 1000;
  const shown = Math.abs(sats) >= 100 ? Math.round(sats) : Math.round(sats * 1000) / 1000;
  return `${shown.toLocaleString("en-US", { maximumFractionDigits: 3 })} sat${shown === 1 ? "" : "s"}`;
}

/** What a kind of work pays a worker, in words. */
export function payText(s: Pick<Skill, "paySats" | "payPer">): string {
  if (!s.paySats) return "Unpaid";
  return `${s.paySats.toLocaleString("en-US")} sat${s.paySats === 1 ? "" : "s"} ${s.payPer === "file" ? "a page" : "an answer"}`;
}

/** A month (`YYYY-MM`) in words: `Dec 2026`. */
export function monthText(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** A refusal's words: the step's error message without the tool's wrapping. */
export function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/^step_run(?: refused)?: /, "");
}

/** What a task asked a worker, in a line: its `title` or `ask`, else its fields. */
export function askedOf(show: unknown): string {
  if (typeof show === "string") return show.trim();
  if (!show || typeof show !== "object" || Array.isArray(show)) return "";
  const s = show as Record<string, unknown>;
  const words = [s["title"], s["ask"]].filter((v): v is string => typeof v === "string" && !!v.trim());
  if (words.length) return words.join(" · ");
  return answerFields(show).slice(0, 2).map(([k, v]) => `${labelOf(k)}: ${v}`).join(" · ");
}

/** The files of the answer as it stands: the task's, once accepted; else its newest turn's. */
export function answerFilesOf(t: Pick<Task, "attachments" | "leases">): SentFile[] {
  if (t.attachments?.length) return t.attachments;
  return [...t.leases].reverse().find((l) => l.attachments?.length)?.attachments ?? [];
}

/** The answer as it stands: the task's, once accepted; else its newest turn's. */
export function answerOf(t: Pick<Task, "answer" | "leases" | "state">): unknown {
  if (t.state === "accepted") return t.answer;
  return [...t.leases].reverse().find((l) => l.answer !== undefined)?.answer;
}

/** Who did a task: the worker whose answer it is, by label. */
export function workerOf(t: Pick<Task, "by" | "leases">): string | undefined {
  return t.by ?? t.leases.at(-1)?.worker;
}

/** Test accuracy in words: `4/5 (80%)`, or empty when never answered. */
export function rightText(t: Pick<TestItem, "answered" | "right">): string {
  if (!t.answered) return "";
  const pct = Math.round((t.right / t.answered) * 100);
  return `${t.right}/${t.answered} (${pct}%)`;
}

/** Compact one-line preview of a JSON value. */
export function jsonLine(v: unknown, max = 64): string {
  const s = JSON.stringify(v) ?? "";
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Parse JSON with a plain error message on failure. */
export function parseJson(text: string, label: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (err) {
    return { ok: false, error: `${label}: ${err instanceof Error ? err.message : "invalid JSON"}` };
  }
}
