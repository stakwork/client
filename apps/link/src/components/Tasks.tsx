// This customer's tasks at Stakwork, as Stakwork's own admin page lists and
// opens them (stakwork/stakwork apps/admin/src/components/Tasks.tsx): fifty
// to a page, newest first, each with its first page, what it asked, the
// worker by label, and where it stands. One opens to its answer as
// labelled fields (nothing when it is empty), its pages as a grid, what the
// check here said, the run here it belongs to, and OK or Send back while it
// waits for this box's OK.
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { useHost, useStrutClient } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  STATE_WORDS, STEP, answerFields, answerFilesOf, answerOf, askedOf, fmtWhen, hasAnswer, labelOf, nestedAnswer, pagesText, workerOf,
  type Check, type Skill, type State, type Task,
} from "../lib/view";
import { Back, Chip, Empty, ErrorLine, JsonTree, Label, Loading, Note } from "./bits";
import { OnePicture, PageGrid, ReviewControl, TaskFileView, Thumb, VerdictBadge, pictureFile } from "./review";

/** Tasks read at a time. */
const PAGE = 50;

/** A state Stakwork's box can keep a list to by its task status; the rest are kept to here, on the page read. */
const STATUS_OF: Partial<Record<State, string>> = { checking: "judging", returned: "returned", accepted: "settled" };

/** The states a list may keep to. */
const FILTERS: Array<[State | "", string]> = [
  ["", "All"],
  ["checking", "To check"],
  ["working", "In progress"],
  ["open", "Waiting"],
  ["returned", "Sent back"],
  ["accepted", "Accepted"],
  ["ended", "Ended"],
];

const titleOf = (skills: Skill[], name: string): string => skills.find((s) => s.name === name)?.title ?? name;

export function StatusBadge(props: { state: State }) {
  const variant = props.state === "checking" ? "default" : props.state === "ended" ? "destructive" : props.state === "accepted" ? "secondary" : "outline";
  return <Badge variant={variant}>{STATE_WORDS[props.state] ?? props.state}</Badge>;
}

/** This customer's tasks, fifty to a page: of one kind of work, or in one state. */
export function TaskList(props: { skills: Skill[]; open: (id: string) => void; skill: string; setSkill: (s: string) => void; state: State | ""; setState: (s: State | "") => void }) {
  const client = useStrutClient();
  // Each page starts before the last one's newest: the first, at none.
  const [pages, setPages] = useState<Array<number | undefined>>([undefined]);
  const before = pages[pages.length - 1];
  const status = props.state ? STATUS_OF[props.state] : undefined;
  const q = useQuery({
    queryKey: ["stakwork", "tasks", props.skill, status ?? "", before ?? 0],
    queryFn: () => client.run<{ tasks: Task[] }>(STEP.tasks, { ...(props.skill ? { skill: props.skill } : {}), ...(status ? { status } : {}), limit: PAGE, ...(before !== undefined ? { before } : {}) }),
  });
  const all = q.data?.tasks ?? [];
  const tasks = props.state ? all.filter((t) => t.state === props.state) : all;
  const reset = () => setPages([undefined]);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label="Work"
          value={props.skill}
          onChange={(e) => {
            props.setSkill(e.target.value);
            reset();
          }}
        >
          <NativeSelectOption value="">All work</NativeSelectOption>
          {props.skills.map((s) => (
            <NativeSelectOption key={s.name} value={s.name}>
              {s.title ?? s.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([value, words]) => (
            <Chip
              key={value || "all"}
              on={props.state === value}
              onClick={() => {
                props.setState(value);
                reset();
              }}
            >
              {words}
            </Chip>
          ))}
        </div>
      </div>
      {q.error ? (
        <ErrorLine error={q.error} />
      ) : !q.data ? (
        <Loading>Reading the tasks…</Loading>
      ) : tasks.length === 0 ? (
        <Empty>{props.state || pages.length > 1 ? "Nothing here." : "No tasks yet."}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12" />
                <TableHead>Task</TableHead>
                <TableHead>Worker</TableHead>
                <TableHead>Asked</TableHead>
                <TableHead className="w-36">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasks.map((t) => {
                const files = answerFilesOf(t);
                const pic = files.find(pictureFile);
                // What it asked, as its run named it; else the kind of work. Under it, its pages and (on every kind's list) its kind.
                const asked = askedOf(t.show);
                const line = [files.length ? pagesText(files.length) : "", asked && !props.skill ? titleOf(props.skills, t.skill) : ""].filter(Boolean).join(" · ");
                return (
                  <TableRow key={t.id} className={cn("cursor-pointer", t.state !== "accepted" && t.state !== "checking" && "text-muted-foreground")} onClick={() => props.open(t.id)}>
                    <TableCell className="pr-0">
                      <Thumb task={t.id} file={pic} className="size-10" dashed={!files.length && !hasAnswer(answerOf(t))} words />
                    </TableCell>
                    <TableCell className="max-w-80">
                      <div className="truncate font-medium text-foreground">{asked || titleOf(props.skills, t.skill)}</div>
                      {line && <div className="truncate text-xs text-muted-foreground">{line}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{workerOf(t) ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{fmtWhen(t.created)}</TableCell>
                    <TableCell>
                      <StatusBadge state={t.state} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={pages.length < 2} onClick={() => setPages((p) => p.slice(0, -1))}>
          <ChevronLeft /> Newer
        </Button>
        <Button size="sm" variant="outline" disabled={all.length < PAGE} onClick={() => setPages((p) => [...p, all[all.length - 1]!.created])}>
          Older <ChevronRight />
        </Button>
      </div>
    </section>
  );
}

/** A card of the task's page: a small heading, and what it holds. */
function Card(props: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3 rounded-lg border p-4", props.className)}>
      <div className="flex flex-wrap items-baseline gap-2">
        <Label>{props.title}</Label>
        {props.aside && <span className="ml-auto text-xs text-muted-foreground">{props.aside}</span>}
      </div>
      {props.children}
    </section>
  );
}

/** Fields as a short list, label and value. */
export function Fields(props: { fields: Array<[string, string]>; small?: boolean }) {
  return (
    <dl className={cn("m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5", props.small ? "gap-y-1 text-xs" : "gap-y-2 text-sm")}>
      {props.fields.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{labelOf(k)}</dt>
          <dd className="m-0 font-medium break-words whitespace-pre-line">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One answer: its pages as a grid (one picture large in place), its other
 *  files by name, and its fields with a value. An empty answer shows nothing. */
export function AnswerView(props: { task: string; answer: unknown; files: Array<{ name: string; path: string; mediaType: string }> }) {
  const pictures = props.files.filter(pictureFile);
  const others = props.files.filter((f) => !pictureFile(f));
  const fields = answerFields(props.answer);
  const nested = nestedAnswer(props.answer);
  const plain = props.answer !== null && typeof props.answer === "object" && !Array.isArray(props.answer);
  return (
    <div className="flex flex-col gap-4">
      {pictures.length > 1 ? (
        <div className="flex flex-col gap-2">
          <Note>{pagesText(pictures.length)}</Note>
          <PageGrid task={props.task} files={pictures} />
        </div>
      ) : pictures.length === 1 ? (
        <OnePicture task={props.task} file={pictures[0]!} />
      ) : null}
      {others.length > 0 && (
        <div className="flex flex-col gap-2">
          {others.map((f) => (
            <TaskFileView key={f.path} task={props.task} file={f} />
          ))}
        </div>
      )}
      {fields.length > 0 && <Fields fields={fields} />}
      {(nested || (!plain && hasAnswer(props.answer))) && (
        <div className="rounded-md border p-2">
          <JsonTree value={props.answer} />
        </div>
      )}
    </div>
  );
}

/** What the check here said of a task's answers, and why one was sent back. */
function Said(props: { checks: Check[]; task: Task }) {
  const back = props.task.leases.filter((l) => l.why);
  if (!props.checks.length && !back.length) return null;
  return (
    <Card title="Checks">
      <ul className="flex flex-col gap-2 text-sm">
        {props.checks.map((c, i) => (
          <li key={`c${i}`} className="flex flex-wrap items-center gap-2">
            {c.ok === true ? <VerdictBadge ok /> : c.ok === false ? <VerdictBadge ok={false} /> : <Badge variant="outline">{c.status === "failed" ? "Could not say" : "Checking"}</Badge>}
            {c.why && <span className="break-words text-muted-foreground">{c.why}</span>}
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">{fmtWhen(c.at)}</span>
          </li>
        ))}
        {!props.checks.length &&
          back.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2">
              <VerdictBadge ok={false} />
              <span className="break-words text-muted-foreground">{l.why}</span>
            </li>
          ))}
      </ul>
    </Card>
  );
}

/** One task: what it asked, its answer and pages, what the check said, the run here, and the verdict to give. */
export function TaskDetail(props: { id: string; skills: Skill[]; onBack: () => void }) {
  const client = useStrutClient();
  const host = useHost();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["stakwork", "task", props.id], queryFn: () => client.run<{ task: Task; checks: Check[]; run?: { workflow: string; runId: string } }>(STEP.task, { id: props.id }) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const t = q.data?.task;
  const run = q.data?.run;
  const waiting = t?.leases.find((l) => l.status === "judging" && l.checking);
  const review = async (ok: boolean, why?: string) => {
    if (!t || !waiting) return;
    setBusy(true);
    setError(null);
    try {
      await client.run(STEP.review, { task: t.id, skill: waiting.checking, worker: waiting.worker, verdict: ok ? "ok" : "rejected", ...(why ? { why } : {}) });
      await qc.invalidateQueries({ queryKey: ["stakwork"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  if (q.error) return <ErrorLine error={q.error} />;
  if (!t) return <Loading />;
  const answer = answerOf(t);
  const files = answerFilesOf(t);
  const asked = askedOf(t.show);
  const worker = workerOf(t);
  return (
    <section className="flex flex-col gap-4">
      <Back onClick={props.onBack}>Tasks</Back>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-lg font-semibold">{titleOf(props.skills, t.skill)}</h2>
        <StatusBadge state={t.state} />
        {run && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => void host.openLink(`?wf=${encodeURIComponent(run.workflow)}&run=${encodeURIComponent(run.runId)}`).catch(() => {})}>
            <ExternalLink /> Open run
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        {worker && <span>{worker}</span>}
        <span>Asked {fmtWhen(t.created)}</span>
        {t.settledAt !== undefined && <span>Done {fmtWhen(t.settledAt)}</span>}
      </div>
      {t.why && <ErrorLine error={t.why} />}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {asked && (
            <Card title="Asked">
              <p className="m-0 text-sm break-words">{asked}</p>
            </Card>
          )}
          {(files.length > 0 || hasAnswer(answer)) && (
            <Card title="Answer">
              <AnswerView task={t.id} answer={answer} files={files} />
            </Card>
          )}
          {!files.length && !hasAnswer(answer) && (t.state === "open" || t.state === "working") && <Empty>No answer yet.</Empty>}
          <Said checks={q.data?.checks ?? []} task={t} />
        </div>
        {waiting && (
          <aside className="flex flex-col gap-2">
            <Label>Your OK</Label>
            <ReviewControl busy={busy} onReview={(ok, why) => void review(ok, why)} />
            <ErrorLine error={error} />
          </aside>
        )}
      </div>
    </section>
  );
}
