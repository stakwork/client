// The Stakwork link (stakwork/client/link): whether this box reaches
// Stakwork's, and the workflows each of this customer's skills uses here.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStrutClient } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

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
  check: string | null;
  start: string | null;
  declaredStart: string | null;
}
interface Workflow {
  name: string;
  description?: string;
}

const STEP = {
  status: "stakwork/client/status",
  workflows: "stakwork/client/workflows",
  save: "stakwork/client/save-skill",
};

const when = (ms?: number): string => (ms ? new Date(ms).toLocaleString() : "never");

export default function App() {
  const client = useStrutClient();
  const status = useQuery({ queryKey: ["stakwork-link", "status"], queryFn: () => client.run<Status>(STEP.status, {}), refetchInterval: 60_000 });
  const workflows = useQuery({ queryKey: ["stakwork-link", "workflows"], queryFn: () => client.run<{ workflows: Workflow[] }>(STEP.workflows, {}) });
  const s = status.data;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">Stakwork link</h1>
        {status.isPending ? (
          <p className="text-sm text-muted-foreground">Checking…</p>
        ) : status.error ? (
          <p className="text-sm text-destructive">{String((status.error as Error).message ?? status.error)}</p>
        ) : s ? (
          <LinkLine link={s.link} />
        ) : null}
      </header>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Skills</h2>
        {s && !s.skills.length ? <p className="text-sm text-muted-foreground">No skills yet.</p> : null}
        {s?.skills.map((skill) => <SkillRow key={skill.name} skill={skill} workflows={workflows.data?.workflows ?? []} />)}
      </section>
    </main>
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
      await qc.invalidateQueries({ queryKey: ["stakwork-link", "status"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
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
      {starts ? (
        <Pick label="An answer starts" value={start} onChange={setStart} workflows={workflows} none={skill.declaredStart ? `${skill.declaredStart} (the app's)` : "None"} />
      ) : null}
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
