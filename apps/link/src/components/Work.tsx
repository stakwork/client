// Work: each kind of work this customer has at Stakwork, as Stakwork's own
// admin page lists skills. Whether it is on and what it pays a worker per
// page or per answer, both theirs to set here (`set-work`), and where its
// tasks stand. Who may take it is Stakwork's.
import { useState, type MouseEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useStrutClient } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { STEP, copiesText, payText, type CopiesRule, type Skill } from "../lib/view";
import { Empty, ErrorLine, Note, Stat } from "./bits";

export function Work(props: { skills: Skill[]; open: (skill: string) => void }) {
  const work = props.skills;
  const sum = (k: "open" | "working" | "checking") => work.reduce((n, s) => n + (s.tasks?.[k] ?? 0), 0);
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">Work</h2>
        <Note>What Stakwork's workers do for you.</Note>
      </div>
      <div className="grid grid-cols-3 gap-4 rounded-lg border p-4">
        <Stat value={sum("checking")} label="To check" note="Answers waiting for your OK" />
        <Stat value={sum("working")} label="In progress" note="With a worker" />
        <Stat value={sum("open")} label="Waiting" note="For a worker" />
      </div>
      {work.length === 0 ? (
        <Empty>No work yet.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">On</TableHead>
                <TableHead>Work</TableHead>
                <TableHead>Pays</TableHead>
                <TableHead>Voting</TableHead>
                <TableHead className="text-right">To check</TableHead>
                <TableHead className="text-right">In progress</TableHead>
                <TableHead className="text-right">Waiting</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {work.map((s) => (
                <TableRow key={s.name} className={cn("cursor-pointer", !s.on && "text-muted-foreground")} onClick={() => props.open(s.name)}>
                  <TableCell onClick={stop}>
                    <OnOff skill={s} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{s.title ?? s.name}</span>
                      {s.workersStart && <Badge variant="secondary">Workers start it</Badge>}
                    </div>
                    {s.title && <div className="text-xs text-muted-foreground">{s.name}</div>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap" onClick={stop}>
                    <Pay skill={s} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap" onClick={stop}>
                    <Voting skill={s} />
                  </TableCell>
                  <TableCell className={cn("text-right tabular-nums", (s.tasks?.checking ?? 0) > 0 && "font-semibold")}>{s.tasks?.checking ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.tasks?.working ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.tasks?.open ?? 0}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

/** A click on a control in a row: the row's own click (open its tasks) waits. */
const stop = (e: MouseEvent) => e.stopPropagation();

/** Set a kind of work's switch, pay, or voting rule at Stakwork, then read the work again. */
function useSetWork() {
  const client = useStrutClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cfg: { name: string; enabled?: boolean; paySats?: number; copies?: CopiesRule | null }) => client.run(STEP.setWork, cfg),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stakwork", "status"] }),
  });
}

function OnOff(props: { skill: Skill }) {
  const set = useSetWork();
  return (
    <div className="flex flex-col gap-1">
      <Switch
        checked={props.skill.on}
        disabled={set.isPending}
        aria-label={`${props.skill.title ?? props.skill.name}: ${props.skill.on ? "on" : "off"}`}
        onCheckedChange={(on) => set.mutate({ name: props.skill.name, enabled: on })}
      />
      {set.error ? <ErrorLine error={set.error} className="text-xs" /> : null}
    </div>
  );
}

function Pay(props: { skill: Skill }) {
  const set = useSetWork();
  const [editing, setEditing] = useState(false);
  const [sats, setSats] = useState("");
  const per = props.skill.payPer === "file" ? "a page" : "an answer";
  const value = Number(sats);
  const valid = sats.trim() !== "" && Number.isInteger(value) && value >= 0;
  if (!editing) {
    return (
      <div className="flex items-center gap-1">
        <span>{payText(props.skill)}</span>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="Change pay"
          onClick={() => {
            setSats(String(props.skill.paySats ?? 0));
            set.reset();
            setEditing(true);
          }}
        >
          <Pencil className="size-3.5" />
        </Button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) set.mutate({ name: props.skill.name, paySats: value }, { onSuccess: () => setEditing(false) });
      }}
    >
      <div className="flex items-center gap-2">
        <Input type="number" inputMode="numeric" min={0} step={1} value={sats} onChange={(e) => setSats(e.target.value)} className="h-8 w-28" aria-label="Sats" autoFocus />
        <span className="text-muted-foreground">sats {per}</span>
        <Button size="sm" type="submit" disabled={!valid || set.isPending}>
          {set.isPending ? "Saving…" : "Save"}
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
      {set.error ? <ErrorLine error={set.error} className="text-xs" /> : null}
    </form>
  );
}

const COPIES_MAX = 10;
const COPIES_ATTEMPTS_MAX = 50;

function Voting(props: { skill: Skill }) {
  const set = useSetWork();
  const [editing, setEditing] = useState(false);
  const [on, setOn] = useState(false);
  const [maxStr, setMaxStr] = useState("3");
  const [agreeStr, setAgreeStr] = useState("2");
  const [attemptsStr, setAttemptsStr] = useState("");

  if (!editing) {
    return (
      <div className="flex items-center gap-1">
        <span className={cn(!props.skill.copies && "text-muted-foreground")}>{copiesText(props.skill)}</span>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="Change voting"
          onClick={() => {
            const c = props.skill.copies;
            setOn(!!c);
            setMaxStr(String(c?.max ?? 3));
            setAgreeStr(String(c?.agree ?? 2));
            setAttemptsStr(c?.maxAttempts !== undefined ? String(c.maxAttempts) : "");
            set.reset();
            setEditing(true);
          }}
        >
          <Pencil className="size-3.5" />
        </Button>
      </div>
    );
  }

  const max = Number(maxStr);
  const agree = Number(agreeStr);
  const hasAttempts = attemptsStr.trim() !== "";
  const maxAttempts = Number(attemptsStr);

  let problem: string | null = null;
  if (on) {
    if (maxStr.trim() === "" || !Number.isInteger(max) || max < 2 || max > COPIES_MAX) {
      problem = `Votes must be 2 to ${COPIES_MAX}`;
    } else if (agreeStr.trim() === "" || !Number.isInteger(agree) || agree < 1 || agree > max) {
      problem = `Agree must be 1 to ${max}`;
    } else if (hasAttempts && (!Number.isInteger(maxAttempts) || maxAttempts < max || maxAttempts > COPIES_ATTEMPTS_MAX)) {
      problem = `Max attempts must be ${max} to ${COPIES_ATTEMPTS_MAX}`;
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (problem) return;
        const copies: CopiesRule | null = on
          ? { max, agree, ...(hasAttempts ? { maxAttempts } : {}) }
          : null;
        set.mutate({ name: props.skill.name, copies }, { onSuccess: () => setEditing(false) });
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs">
          <Switch checked={on} onCheckedChange={setOn} aria-label="Multiple workers vote" />
          <span>{on ? "Voting on" : "1 worker"}</span>
        </label>
        {on && (
          <>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              <span>Votes</span>
              <Input
                type="number"
                inputMode="numeric"
                min={2}
                max={COPIES_MAX}
                step={1}
                value={maxStr}
                onChange={(e) => setMaxStr(e.target.value)}
                className="h-8 w-16 text-foreground"
                aria-label="Max votes"
                autoFocus
              />
            </label>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              <span>Agree</span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={COPIES_MAX}
                step={1}
                value={agreeStr}
                onChange={(e) => setAgreeStr(e.target.value)}
                className="h-8 w-16 text-foreground"
                aria-label="Required matching answers"
              />
            </label>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              <span>Max attempts</span>
              <Input
                type="number"
                inputMode="numeric"
                min={2}
                max={COPIES_ATTEMPTS_MAX}
                step={1}
                placeholder="Optional"
                value={attemptsStr}
                onChange={(e) => setAttemptsStr(e.target.value)}
                className="h-8 w-20 text-foreground"
                aria-label="Max attempts"
              />
            </label>
          </>
        )}
        <Button size="sm" type="submit" disabled={!!problem || set.isPending}>
          {set.isPending ? "Saving…" : "Save"}
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
      {problem ? <div className="text-xs text-destructive">{problem}</div> : null}
      {set.error ? <ErrorLine error={set.error} className="text-xs" /> : null}
    </form>
  );
}
