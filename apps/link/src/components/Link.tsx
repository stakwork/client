// Link: whether this box reaches Stakwork's, and, out of the way, the
// workflows each kind of work uses here: the one that checks its answers,
// and for work workers start, the one an answer starts.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStrutClient } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { STEP, errorText, fmtWhen, type Skill, type Status, type Workflow } from "../lib/view";
import { Empty, Section } from "./bits";

export function Link(props: { status: Status }) {
  const client = useStrutClient();
  const workflows = useQuery({ queryKey: ["stakwork", "workflows"], queryFn: () => client.run<{ workflows: Workflow[] }>(STEP.workflows, {}) });
  const link = props.status.link;
  return (
    <div className="flex flex-col gap-6">
      <Section title="Link">
        <div className="flex flex-col gap-1 text-sm">
          <div className="flex items-center gap-2">
            {link.ok ? <Badge>Working</Badge> : <Badge variant="destructive">Not working</Badge>}
            <span className="text-muted-foreground">Last check-in: {link.checkedAt ? fmtWhen(link.checkedAt) : "never"}</span>
          </div>
          {!link.ok && link.error ? <p className="text-destructive">{link.error}</p> : null}
          {link.lastError ? <p className="whitespace-pre-wrap text-muted-foreground">{link.lastError}</p> : null}
        </div>
      </Section>
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button size="sm" variant="outline" className="w-fit">
            Workflows
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-3 flex flex-col gap-3">
          {!props.status.skills.length ? <Empty>No work yet.</Empty> : null}
          {props.status.skills.map((skill) => (
            <SkillRow key={skill.name} skill={skill} workflows={workflows.data?.workflows ?? []} />
          ))}
        </CollapsibleContent>
      </Collapsible>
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
      setError(errorText(err));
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
