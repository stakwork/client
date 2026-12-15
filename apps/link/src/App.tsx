// Stakwork (stakwork/client/link): this customer's work on Stakwork's box,
// a simple version of Stakwork's own admin page for their work alone. Work
// (each kind, whether Stakwork has it on, its pay, where its tasks stand),
// Tasks (each one's pages, answer and what this box's check said; Accept or
// Send back), Spent (by month) and Link (whether it works, and each kind's
// workflows here). Workers show by label, never by name.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useHost, useStrutClient } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

interface Status {
  link: { ok: boolean; error?: string; checkedAt?: number; okAt?: number; lastError?: string };
  skills: Skill[];
}
interface Skill {
  name: string;
  title?: string;
  atStakwork: boolean;
  on: boolean;
  workersStart: boolean;
  paySats?: number;
  payPer?: "file";
  tasks?: { open: number; working: number; checking: number };
  check: string | null;
  start: string | null;
  declaredStart: string | null;
}
interface Workflow {
  name: string;
  description?: string;
}
interface Saved {
  name: string;
  mediaType: string;
  size?: number;
  path: string;
}
interface Lease {
  id: string;
  worker: string;
  status: string;
  taken: number;
  handed?: number;
  answer?: unknown;
  attachments?: Saved[];
  why?: string;
  checking?: string;
}
type State = "open" | "working" | "checking" | "returned" | "accepted" | "ended";
interface Task {
  id: string;
  skill: string;
  state: State;
  created: number;
  settledAt?: number;
  answer?: unknown;
  by?: string;
  why?: string;
  attachments?: Saved[];
  leases: Lease[];
  run?: { workflow: string; runId: string };
}
interface Check {
  status: string;
  ok?: boolean;
  why?: string;
  at: number;
}
interface Spent {
  months: Array<{ month: string; msat: number; answers: number; skills: Array<{ skill: string; msat: number; answers: number }> }>;
  msat: number;
}

const STEP = {
  status: "stakwork/client/status",
  workflows: "stakwork/client/workflows",
  save: "stakwork/client/save-skill",
  tasks: "stakwork/client/tasks",
  task: "stakwork/client/task",
  file: "stakwork/client/task-file",
  review: "stakwork/client/review",
  spent: "stakwork/client/spent",
};
/** Tasks read at a time. */
const PAGE = 50;

const STATES: Record<State, string> = {
  open: "Waiting",
  working: "In progress",
  checking: "To check",
  returned: "Sent back",
  accepted: "Accepted",
  ended: "Ended",
};

const when = (ms?: number): string => (ms ? new Date(ms).toLocaleString() : "never");
const sats = (msat: number): string => `${Math.round(msat / 1000).toLocaleString()} sats`;
const errorOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const titleOf = (skills: Skill[], name: string): string => skills.find((s) => s.name === name)?.title ?? name;

export default function App() {
  const client = useStrutClient();
  const status = useQuery({ queryKey: ["stakwork", "status"], queryFn: () => client.run<Status>(STEP.status, {}), refetchInterval: 60_000 });
  const skills = status.data?.skills ?? [];
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
      <header className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">Stakwork</h1>
        {status.data ? status.data.link.ok ? <Badge variant="secondary">Linked</Badge> : <Badge variant="destructive">Not linked</Badge> : null}
      </header>
      {status.error ? <p className="text-sm text-destructive">{errorOf(status.error)}</p> : null}
      <Tabs defaultValue="work">
        <TabsList>
          <TabsTrigger value="work">Work</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="spent">Spent</TabsTrigger>
          <TabsTrigger value="link">Link</TabsTrigger>
        </TabsList>
        <TabsContent value="work">
          <Work skills={skills.filter((s) => s.atStakwork)} loading={status.isPending} />
        </TabsContent>
        <TabsContent value="tasks">
          <Tasks skills={skills} />
        </TabsContent>
        <TabsContent value="spent">
          <SpentTab skills={skills} />
        </TabsContent>
        <TabsContent value="link">{status.data ? <Link status={status.data} /> : null}</TabsContent>
      </Tabs>
    </main>
  );
}

function Work({ skills, loading }: { skills: Skill[]; loading: boolean }) {
  if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!skills.length) return <p className="text-sm text-muted-foreground">No work yet</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Work</TableHead>
          <TableHead>Pays</TableHead>
          <TableHead className="text-right">Waiting</TableHead>
          <TableHead className="text-right">In progress</TableHead>
          <TableHead className="text-right">To check</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {skills.map((s) => (
          <TableRow key={s.name}>
            <TableCell>
              <div className="flex items-center gap-2">
                <span className="font-medium">{s.title ?? s.name}</span>
                {s.on ? null : <Badge variant="outline">Off</Badge>}
              </div>
            </TableCell>
            <TableCell>{s.paySats ? `${s.paySats} sats ${s.payPer === "file" ? "a page" : "an answer"}` : "Unpaid"}</TableCell>
            <TableCell className="text-right">{s.tasks?.open ?? 0}</TableCell>
            <TableCell className="text-right">{s.tasks?.working ?? 0}</TableCell>
            <TableCell className="text-right">{s.tasks?.checking ?? 0}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Tasks({ skills }: { skills: Skill[] }) {
  const client = useStrutClient();
  const [skill, setSkill] = useState("");
  const [befores, setBefores] = useState<number[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const page = (before?: number) => client.run<{ tasks: Task[] }>(STEP.tasks, { ...(skill ? { skill } : {}), limit: PAGE, ...(before !== undefined ? { before } : {}) });
  const first = useQuery({ queryKey: ["stakwork", "tasks", skill], queryFn: () => page() });
  const more = useQuery({
    queryKey: ["stakwork", "tasks", skill, "more", befores],
    enabled: befores.length > 0,
    queryFn: async () => {
      const out: Task[] = [];
      for (const before of befores) out.push(...(await page(before)).tasks);
      return out;
    },
  });
  const tasks = [...(first.data?.tasks ?? []), ...(more.data ?? [])];
  if (open) return <TaskView id={open} skills={skills} onBack={() => setOpen(null)} />;
  return (
    <div className="flex flex-col gap-3">
      <NativeSelect
        value={skill}
        onChange={(e) => {
          setSkill(e.target.value);
          setBefores([]);
        }}
      >
        <NativeSelectOption value="">All work</NativeSelectOption>
        {skills.map((s) => (
          <NativeSelectOption key={s.name} value={s.name}>
            {s.title ?? s.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {first.error ? <p className="text-sm text-destructive">{errorOf(first.error)}</p> : null}
      {first.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : !tasks.length ? <p className="text-sm text-muted-foreground">No tasks yet</p> : null}
      {tasks.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Work</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Worker</TableHead>
              <TableHead>Asked</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tasks.map((t) => (
              <TableRow key={t.id} className="cursor-pointer" onClick={() => setOpen(t.id)}>
                <TableCell>{titleOf(skills, t.skill)}</TableCell>
                <TableCell>
                  <StateBadge state={t.state} />
                </TableCell>
                <TableCell>{t.by ?? t.leases.at(-1)?.worker ?? ""}</TableCell>
                <TableCell>{when(t.created)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      {tasks.length && tasks.length % PAGE === 0 ? (
        <div>
          <Button size="sm" variant="outline" onClick={() => setBefores((b) => [...b, tasks.at(-1)!.created])}>
            More
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function StateBadge({ state }: { state: State }) {
  const variant = state === "checking" ? "default" : state === "ended" ? "destructive" : state === "accepted" ? "secondary" : "outline";
  return <Badge variant={variant}>{STATES[state] ?? state}</Badge>;
}

function TaskView({ id, skills, onBack }: { id: string; skills: Skill[]; onBack: () => void }) {
  const client = useStrutClient();
  const host = useHost();
  const qc = useQueryClient();
  const read = useQuery({ queryKey: ["stakwork", "task", id], queryFn: () => client.run<{ task: Task; checks: Check[]; run?: { workflow: string; runId: string } }>(STEP.task, { id }) });
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = read.data?.task;
  const run = read.data?.run;
  const last = t?.leases.at(-1);
  const waiting = t?.leases.find((l) => l.status === "judging" && l.checking);
  const files = t?.attachments?.length ? t.attachments : (last?.attachments ?? []);
  const worker = t?.by ?? last?.worker;
  const review = async (verdict: "ok" | "rejected") => {
    if (!t || !waiting) return;
    setBusy(true);
    setError(null);
    try {
      await client.run(STEP.review, { task: t.id, skill: waiting.checking, worker: waiting.worker, verdict, ...(verdict === "rejected" ? { why } : {}) });
      setWhy("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["stakwork", "task", id] }),
        qc.invalidateQueries({ queryKey: ["stakwork", "tasks"] }),
        qc.invalidateQueries({ queryKey: ["stakwork", "status"] }),
      ]);
    } catch (err) {
      setError(errorOf(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button size="sm" variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>
      {read.error ? <p className="text-sm text-destructive">{errorOf(read.error)}</p> : null}
      {read.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {t ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-medium">{titleOf(skills, t.skill)}</h2>
            <StateBadge state={t.state} />
            {worker ? <span className="text-sm text-muted-foreground">{worker}</span> : null}
            <span className="text-sm text-muted-foreground">{when(t.created)}</span>
            {run ? (
              <Button size="sm" variant="outline" onClick={() => void host.openLink(`?wf=${encodeURIComponent(run.workflow)}&run=${encodeURIComponent(run.runId)}`)}>
                Open run
              </Button>
            ) : null}
          </div>
          {t.why ? <p className="text-sm text-destructive">{t.why}</p> : null}
          {t.answer !== undefined || last?.answer !== undefined ? <Answer value={t.answer ?? last?.answer} /> : null}
          {files.length ? <Pages task={t.id} files={files} /> : null}
          <Said checks={read.data?.checks ?? []} leases={t.leases} />
          {waiting ? (
            <div className="flex flex-col gap-2 rounded-lg border p-4">
              <Textarea value={why} onChange={(e) => setWhy(e.target.value)} placeholder="What to fix" />
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
              <div className="flex gap-2">
                <Button size="sm" disabled={busy} onClick={() => void review("ok")}>
                  Accept
                </Button>
                <Button size="sm" variant="outline" disabled={busy || !why.trim()} onClick={() => void review("rejected")}>
                  Send back
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Answer({ value }: { value: unknown }) {
  return <pre className="overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(value, null, 2)}</pre>;
}

function Pages({ task, files }: { task: string; files: Saved[] }) {
  const [shown, setShown] = useState<string | null>(files[0]?.path ?? null);
  const file = files.find((f) => f.path === shown);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">
        {files.map((f, i) => (
          <Button key={f.path} size="sm" variant={f.path === shown ? "default" : "outline"} onClick={() => setShown(f.path)}>
            {i + 1}
          </Button>
        ))}
      </div>
      {file ? <Page task={task} file={file} /> : null}
    </div>
  );
}

function Page({ task, file }: { task: string; file: Saved }) {
  const client = useStrutClient();
  const read = useQuery({ queryKey: ["stakwork", "file", task, file.path], queryFn: () => client.run<{ mediaType: string; text?: string; base64?: string }>(STEP.file, { task, path: file.path }) });
  if (read.error) return <p className="text-sm text-destructive">{errorOf(read.error)}</p>;
  const f = read.data;
  if (!f) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (f.base64 && f.mediaType.startsWith("image/")) return <img className="max-h-[70vh] w-auto rounded-md border" alt={file.name} src={`data:${f.mediaType};base64,${f.base64}`} />;
  if (typeof f.text === "string") return <pre className="overflow-auto rounded-md bg-muted p-3 text-xs">{f.text}</pre>;
  return <p className="text-sm text-muted-foreground">{file.name}</p>;
}

function Said({ checks, leases }: { checks: Check[]; leases: Lease[] }) {
  const back = leases.filter((l) => l.why);
  if (!checks.length && !back.length) return null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <h3 className="font-medium text-muted-foreground">Checks</h3>
      {checks.map((c, i) => (
        <p key={`c${i}`}>
          {c.ok === true ? "OK" : c.ok === false ? "Sent back" : c.status === "failed" ? "Could not say" : "Checking"}
          {c.why ? `: ${c.why}` : ""}
        </p>
      ))}
      {back.map((l) => (
        <p key={l.id} className="text-muted-foreground">
          {l.worker}: {l.why}
        </p>
      ))}
    </div>
  );
}

function SpentTab({ skills }: { skills: Skill[] }) {
  const client = useStrutClient();
  const spent = useQuery({ queryKey: ["stakwork", "spent"], queryFn: () => client.run<Spent>(STEP.spent, {}) });
  if (spent.error) return <p className="text-sm text-destructive">{errorOf(spent.error)}</p>;
  if (!spent.data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!spent.data.months.length) return <p className="text-sm text-muted-foreground">Nothing spent yet</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Month</TableHead>
          <TableHead>Work</TableHead>
          <TableHead className="text-right">Answers</TableHead>
          <TableHead className="text-right">Paid</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {spent.data.months.flatMap((m) => [
          <TableRow key={m.month}>
            <TableCell className="font-medium">{m.month}</TableCell>
            <TableCell />
            <TableCell className="text-right">{m.answers}</TableCell>
            <TableCell className="text-right">{sats(m.msat)}</TableCell>
          </TableRow>,
          ...m.skills.map((k) => (
            <TableRow key={`${m.month}:${k.skill}`}>
              <TableCell />
              <TableCell className="text-muted-foreground">{titleOf(skills, k.skill)}</TableCell>
              <TableCell className="text-right text-muted-foreground">{k.answers}</TableCell>
              <TableCell className="text-right text-muted-foreground">{sats(k.msat)}</TableCell>
            </TableRow>
          )),
        ])}
      </TableBody>
    </Table>
  );
}

function Link({ status }: { status: Status }) {
  const client = useStrutClient();
  const workflows = useQuery({ queryKey: ["stakwork", "workflows"], queryFn: () => client.run<{ workflows: Workflow[] }>(STEP.workflows, {}) });
  return (
    <div className="flex flex-col gap-6">
      <LinkLine link={status.link} />
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button size="sm" variant="outline">
            Workflows
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-3 flex flex-col gap-3">
          {!status.skills.length ? <p className="text-sm text-muted-foreground">No work yet</p> : null}
          {status.skills.map((skill) => (
            <SkillRow key={skill.name} skill={skill} workflows={workflows.data?.workflows ?? []} />
          ))}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

function LinkLine({ link }: { link: Status["link"] }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex items-center gap-2">
        {link.ok ? <Badge>Working</Badge> : <Badge variant="destructive">Not working</Badge>}
        <span className="text-muted-foreground">Last check-in: {when(link.checkedAt)}</span>
      </div>
      {!link.ok && link.error ? <p className="text-destructive">{link.error}</p> : null}
      {link.lastError ? <p className="whitespace-pre-wrap text-muted-foreground">{link.lastError}</p> : null}
    </div>
  );
}

function SkillRow({ skill, workflows }: { skill: Skill; workflows: Workflow[] }) {
  const client = useStrutClient();
  const qc = useQueryClient();
  const [check, setCheck] = useState(skill.check ?? "");
  const [start, setStart] = useState(skill.start ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setCheck(skill.check ?? "");
    setStart(skill.start ?? "");
  }, [skill.check, skill.start]);
  const changed = check !== (skill.check ?? "") || start !== (skill.start ?? "");
  const starts = skill.workersStart || !!skill.declaredStart;
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await client.run(STEP.save, { name: skill.name, check: check || null, ...(starts ? { start: start || null } : {}) });
      await qc.invalidateQueries({ queryKey: ["stakwork", "status"] });
    } catch (err) {
      setError(errorOf(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center gap-2">
        <span className="font-medium">{skill.title ?? skill.name}</span>
        {skill.workersStart ? <Badge variant="secondary">Workers start it</Badge> : null}
        {!skill.atStakwork ? <Badge variant="outline">Not found on Stakwork</Badge> : !skill.on ? <Badge variant="outline">Off at Stakwork</Badge> : null}
      </div>
      <Pick label="Checks its answers" value={check} onChange={setCheck} workflows={workflows} none="None" />
      {starts ? <Pick label="An answer starts" value={start} onChange={setStart} workflows={workflows} none={skill.declaredStart ? `${skill.declaredStart} (the app's)` : "None"} /> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div>
        <Button size="sm" disabled={!changed || saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

function Pick({ label, value, onChange, workflows, none }: { label: string; value: string; onChange: (v: string) => void; workflows: Workflow[]; none: string }) {
  const names = workflows.some((w) => w.name === value) || !value ? workflows : [{ name: value }, ...workflows];
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)}>
        <NativeSelectOption value="">{none}</NativeSelectOption>
        {names.map((w) => (
          <NativeSelectOption key={w.name} value={w.name}>
            {w.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}
