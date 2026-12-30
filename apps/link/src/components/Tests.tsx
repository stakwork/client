// Tests: manage known-answer test questions (control jobs), onboarding and
// ongoing swap/accuracy rules, accuracy stats, and low-supply alerts for this
// customer's skills. Workers appear only by anonymized label.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Pencil, Plus, Upload, X } from "lucide-react";
import { fileData, useStrutClient } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  STEP,
  TEST_DEFAULTS,
  askedOf,
  fmtWhen,
  jsonLine,
  parseJson,
  rightText,
  type Skill,
  type TestDetailResponse,
  type TestItem,
  type TestListResponse,
  type TestRules,
} from "../lib/view";
import { Back, Empty, ErrorLine, JsonTree, Label, Loading, Note, Section } from "./bits";

type RuleKey = keyof TestRules;
const RULE_KEYS: RuleKey[] = ["qualify", "practice", "rate", "newRate", "newTasks", "threshold", "window", "minGraded"];

/** Plain-language collapsed warning bar for one or more test-supply warnings. */
export function SupplyWarnings(props: { items: Array<{ skill?: string; text: string }>; onOpenSkill?: (skill: string) => void }) {
  const [open, setOpen] = useState(false);
  const { items } = props;
  if (!items.length) return null;
  if (items.length === 1) {
    const one = items[0]!;
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300" role="status">
        <AlertTriangle className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">Warning: {one.text}</span>
        {one.skill && props.onOpenSkill && (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => props.onOpenSkill!(one.skill!)}>
            Manage tests
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300" role="status">
      <div className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0" />
        <span className="flex-1">
          {items.length} warnings about test questions
        </span>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide" : "Show"}
        </Button>
      </div>
      {open && (
        <ul className="mt-2 flex flex-col gap-1.5 border-t border-amber-500/20 pt-2 text-xs">
          {items.map((item, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2">
              <span>{item.text}</span>
              {item.skill && props.onOpenSkill && (
                <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => props.onOpenSkill!(item.skill!)}>
                  Manage tests
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Tests(props: { skills: Skill[]; skill: string; setSkill: (name: string) => void }) {
  const { skills } = props;
  const selected = skills.find((s) => s.name === props.skill) ?? skills[0];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<TestItem | "new" | null>(null);

  useEffect(() => {
    if (selected && selected.name !== props.skill) props.setSkill(selected.name);
  }, [selected?.name]);

  if (!skills.length) {
    return (
      <Section title="Test questions">
        <Empty>No skills yet. Publish a work page to configure test questions.</Empty>
      </Section>
    );
  }

  if (editing && selected) {
    return (
      <TestEditor
        skill={selected}
        test={editing === "new" ? undefined : editing}
        onDone={(savedId) => {
          setEditing(null);
          if (savedId) setSelectedId(savedId);
        }}
      />
    );
  }

  if (selectedId && selected) {
    return (
      <TestDetail
        id={selectedId}
        onBack={() => setSelectedId(null)}
        onEdit={(t) => setEditing(t)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Test questions</h2>
          <Note>Known-answer control jobs to qualify workers and track ongoing accuracy.</Note>
        </div>
        <div className="flex items-center gap-2">
          <NativeSelect
            aria-label="Skill"
            value={selected?.name ?? ""}
            onChange={(e) => {
              props.setSkill(e.target.value);
              setSelectedId(null);
            }}
          >
            {skills.map((s) => (
              <NativeSelectOption key={s.name} value={s.name}>
                {s.title ?? s.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {selected && (
            <Button size="sm" onClick={() => setEditing("new")} disabled={selected.keep || selected.payPer === "file"}>
              <Plus className="size-4" /> New test
            </Button>
          )}
        </div>
      </div>

      {selected && <SkillTestsView skill={selected} onOpen={setSelectedId} />}
    </div>
  );
}

function SkillTestsView(props: { skill: Skill; onOpen: (id: string) => void }) {
  const client = useStrutClient();
  const q = useQuery({
    queryKey: ["stakwork", "tests", props.skill.name],
    queryFn: () => client.run<TestListResponse>(STEP.tests, { skill: props.skill.name }),
  });
  const warnings = (q.data?.warnings ?? props.skill.warnings ?? []).map((text) => ({ text }));
  const tests = q.data?.tests ?? [];

  return (
    <div className="flex flex-col gap-6">
      <SupplyWarnings items={warnings} />
      <RulesEditor skill={props.skill} />
      <Section title="Questions" aside={tests.length ? <Note>{tests.length} written</Note> : undefined}>
        {q.error ? (
          <ErrorLine error={q.error} />
        ) : !q.data ? (
          <Loading>Reading test questions…</Loading>
        ) : tests.length === 0 ? (
          <Empty>No test questions written for {props.skill.title ?? props.skill.name} yet.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kind</TableHead>
                  <TableHead>Prompt</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead className="text-right">Answered</TableHead>
                  <TableHead className="text-right">Right</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tests.map((t) => (
                  <TableRow key={t.id} className="cursor-pointer" onClick={() => props.onOpen(t.id)}>
                    <TableCell>
                      <Badge variant={t.practice ? "secondary" : "outline"}>{t.practice ? "Practice" : "Check"}</Badge>
                    </TableCell>
                    <TableCell className="max-w-64 truncate">
                      {askedOf(t.show) || <span className="font-mono text-xs">{jsonLine(t.show, 48)}</span>}
                      {t.files.length > 0 && <span className="text-xs text-muted-foreground"> · {t.files.length === 1 ? "1 file" : `${t.files.length} files`}</span>}
                    </TableCell>
                    <TableCell className="max-w-48 truncate font-mono text-xs">{jsonLine(t.expected, 48)}</TableCell>
                    <TableCell className="text-right tabular-nums">{t.answered}</TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">{rightText(t) || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>
    </div>
  );
}

function RulesEditor(props: { skill: Skill }) {
  const client = useStrutClient();
  const qc = useQueryClient();
  const unsupported = props.skill.keep === true || props.skill.payPer === "file";
  const initial = (r?: TestRules): Record<RuleKey, string> => {
    const src = { ...TEST_DEFAULTS, ...r };
    return Object.fromEntries(RULE_KEYS.map((k) => [k, String(src[k])])) as Record<RuleKey, string>;
  };
  const [on, setOn] = useState(!!props.skill.tests);
  const [vals, setVals] = useState<Record<RuleKey, string>>(() => initial(props.skill.tests));
  const [localErr, setLocalErr] = useState<string | null>(null);

  useEffect(() => {
    setOn(!!props.skill.tests);
    setVals(initial(props.skill.tests));
    setLocalErr(null);
  }, [props.skill.name, JSON.stringify(props.skill.tests)]);

  const save = useMutation({
    mutationFn: (tests: TestRules | null) => client.run(STEP.setWork, { name: props.skill.name, tests }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["stakwork", "status"] });
      qc.invalidateQueries({ queryKey: ["stakwork", "tests", props.skill.name] });
    },
  });

  if (unsupported) {
    return (
      <Section title="Accuracy rules">
        <Note>Test questions are available only for single-answer work (not work saved over time or paid per file).</Note>
      </Section>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalErr(null);
    if (!on) {
      save.mutate(null);
      return;
    }
    const parsed: Partial<TestRules> = {};
    for (const k of RULE_KEYS) {
      const n = Number(vals[k]);
      if (vals[k].trim() === "" || !Number.isFinite(n)) {
        setLocalErr(`${k} must be a number`);
        return;
      }
      parsed[k] = n;
    }
    save.mutate(parsed as TestRules);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold">Accuracy rules</h3>
          <Switch checked={on} onCheckedChange={setOn} aria-label="Enable test questions" />
          <span className="text-xs text-muted-foreground">{on ? "On" : "Off"}</span>
        </div>
        <Button size="sm" type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save rules"}
        </Button>
      </div>
      {!on ? (
        <Note>Off: workers receive real tasks immediately with no test questions mixed in.</Note>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
          <RuleField label="Tests to qualify" hint="before real work" value={vals.qualify} onChange={(qualify) => setVals((v) => ({ ...v, qualify }))} />
          <RuleField label="Practice tests first" hint="unpaid; 0 for none" value={vals.practice} onChange={(practice) => setVals((v) => ({ ...v, practice }))} />
          <RuleField label="Ongoing swap rate" hint="0 to 1" value={vals.rate} onChange={(rate) => setVals((v) => ({ ...v, rate }))} />
          <RuleField label="New-worker swap rate" hint="0 to 1" value={vals.newRate} onChange={(newRate) => setVals((v) => ({ ...v, newRate }))} />
          <RuleField label="New for (tasks)" hint="real answers" value={vals.newTasks} onChange={(newTasks) => setVals((v) => ({ ...v, newTasks }))} />
          <RuleField label="Accuracy threshold" hint="0 to 1; under revokes" value={vals.threshold} onChange={(threshold) => setVals((v) => ({ ...v, threshold }))} />
          <RuleField label="Rolling window" hint="graded tests" value={vals.window} onChange={(window) => setVals((v) => ({ ...v, window }))} />
          <RuleField label="Min graded" hint="before enforcing" value={vals.minGraded} onChange={(minGraded) => setVals((v) => ({ ...v, minGraded }))} />
        </div>
      )}
      {localErr && <ErrorLine error={localErr} />}
      {save.error && <ErrorLine error={save.error} />}
    </form>
  );
}

function RuleField(props: { label: string; hint?: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium">{props.label}</span>
      <Input type="number" step="any" value={props.value} onChange={(e) => props.onChange(e.target.value)} className="h-8 text-sm" />
      {props.hint && <span className="text-[11px] text-muted-foreground">{props.hint}</span>}
    </label>
  );
}

async function asTestFile(f: File) {
  const read = await fileData(f);
  if (!("data" in read)) throw new Error(`${f.name} could not be read`);
  return { name: f.name, mediaType: f.type || "application/octet-stream", data: read.data };
}

function TestEditor(props: { skill: Skill; test?: TestItem; onDone: (id?: string) => void }) {
  const client = useStrutClient();
  const qc = useQueryClient();
  const existing = props.test;
  const [practice, setPractice] = useState(existing?.practice ?? false);
  const [showText, setShowText] = useState(() => (existing ? JSON.stringify(existing.show, null, 2) : "{\n  \n}"));
  const [expectedText, setExpectedText] = useState(() => (existing ? JSON.stringify(existing.expected, null, 2) : "{\n  \n}"));
  const [explain, setExplain] = useState(existing?.explain ?? "");
  const [files, setFiles] = useState<Array<{ name: string; mediaType: string; data: string }>>([]);
  const [localErr, setLocalErr] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (payload: Record<string, unknown>) => client.run<TestItem>(STEP.saveTest, payload),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["stakwork", "tests", props.skill.name] });
      qc.invalidateQueries({ queryKey: ["stakwork", "test", saved.id] });
      qc.invalidateQueries({ queryKey: ["stakwork", "status"] });
      props.onDone(saved.id);
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalErr(null);
    const show = parseJson(showText, "Prompt");
    if (!show.ok) return setLocalErr(show.error);
    const expected = parseJson(expectedText, "Expected answer");
    if (!expected.ok) return setLocalErr(expected.error);
    save.mutate({
      ...(existing ? { id: existing.id } : { skill: props.skill.name }),
      practice,
      show: show.value,
      expected: expected.value,
      ...(practice && explain.trim() ? { explain: explain.trim() } : existing?.explain ? { explain: null } : {}),
      ...(files.length ? { files } : {}),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Back onClick={() => props.onDone()}>Back to tests</Back>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{existing ? "Edit test question" : `New test question · ${props.skill.title ?? props.skill.name}`}</h2>
        <Button size="sm" type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={practice} onCheckedChange={setPractice} aria-label="Practice test" />
        <span>Practice test (unpaid; shows the right answer and explanation immediately)</span>
      </label>
      <label className="flex flex-col gap-1">
        <Label>Shown to worker (JSON)</Label>
        <Textarea rows={4} className="font-mono text-xs" value={showText} onChange={(e) => setShowText(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        <Label>Expected answer (JSON)</Label>
        <Textarea rows={4} className="font-mono text-xs" value={expectedText} onChange={(e) => setExpectedText(e.target.value)} />
      </label>
      {practice && (
        <label className="flex flex-col gap-1">
          <Label>Explanation (optional)</Label>
          <Textarea rows={2} value={explain} onChange={(e) => setExplain(e.target.value)} placeholder="Shown to the worker after they answer" />
        </label>
      )}
      <div className="flex flex-col gap-2">
        <Label>Files (optional)</Label>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted">
            <Upload className="size-3.5" /> Add files
            <input
              type="file"
              multiple
              className="hidden"
              onChange={async (e) => {
                const picked = Array.from(e.target.files ?? []);
                if (!picked.length) return;
                try {
                  const next = await Promise.all(picked.map(asTestFile));
                  setFiles((prev) => [...prev, ...next]);
                } catch (err) {
                  setLocalErr(err instanceof Error ? err.message : String(err));
                }
                e.target.value = "";
              }}
            />
          </label>
          {files.map((f, i) => (
            <Badge key={i} variant="secondary" className="gap-1">
              {f.name}
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}>
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      </div>
      {localErr && <ErrorLine error={localErr} />}
      {save.error && <ErrorLine error={save.error} />}
    </form>
  );
}

function TestDetail(props: { id: string; onBack: () => void; onEdit: (t: TestItem) => void }) {
  const client = useStrutClient();
  const q = useQuery({
    queryKey: ["stakwork", "test", props.id],
    queryFn: () => client.run<TestDetailResponse>(STEP.test, { id: props.id }),
  });

  if (q.error) {
    return (
      <div className="flex flex-col gap-3">
        <Back onClick={props.onBack}>Back to tests</Back>
        <ErrorLine error={q.error} />
      </div>
    );
  }
  if (!q.data) return <Loading>Reading test question…</Loading>;
  const { test, turns } = q.data;

  return (
    <div className="flex flex-col gap-5">
      <Back onClick={props.onBack}>Back to tests</Back>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={test.practice ? "secondary" : "outline"}>{test.practice ? "Practice" : "Check"}</Badge>
          <h2 className="text-base font-semibold">{test.skill}</h2>
          <Note>{rightText(test) ? `${rightText(test)} right` : "Not answered yet"}</Note>
        </div>
        <Button size="sm" variant="outline" onClick={() => props.onEdit(test)}>
          <Pencil className="size-3.5" /> Edit
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1 rounded-lg border p-3">
          <Label>Shown to worker</Label>
          <JsonTree value={test.show} />
        </div>
        <div className="flex flex-col gap-1 rounded-lg border p-3">
          <Label>Expected answer</Label>
          <JsonTree value={test.expected} />
          {test.explain && <Note className="mt-2">Explanation: {test.explain}</Note>}
        </div>
      </div>
      <Section title="Worker answers" aside={<Note>{turns.length} total</Note>}>
        {turns.length === 0 ? (
          <Empty>No worker has answered this test question yet.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Worker</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Answer</TableHead>
                  <TableHead className="text-right">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {turns.map((turn) => (
                  <TableRow key={turn.id}>
                    <TableCell className="font-medium">{turn.worker}</TableCell>
                    <TableCell>
                      {turn.passed === true ? (
                        <Badge variant="secondary">Right</Badge>
                      ) : turn.passed === false ? (
                        <Badge variant="destructive">Wrong</Badge>
                      ) : (
                        <Badge variant="outline">{turn.status}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="max-w-64 truncate font-mono text-xs">{turn.answer !== undefined ? jsonLine(turn.answer, 60) : "—"}</TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground">{fmtWhen(turn.ended ?? turn.taken)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>
    </div>
  );
}
