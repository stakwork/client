// Work: each kind of work this customer has at Stakwork, as Stakwork's own
// admin page lists skills. Whether Stakwork has it on (theirs to decide),
// what it pays a worker per page or per answer, and where its tasks stand.
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { payText, type Skill } from "../lib/view";
import { Empty, Note, Stat } from "./bits";

export function Work(props: { skills: Skill[]; open: (skill: string) => void }) {
  const work = props.skills.filter((s) => s.atStakwork);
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
                <TableHead>Work</TableHead>
                <TableHead>Pays</TableHead>
                <TableHead className="text-right">To check</TableHead>
                <TableHead className="text-right">In progress</TableHead>
                <TableHead className="text-right">Waiting</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {work.map((s) => (
                <TableRow key={s.name} className={cn("cursor-pointer", !s.on && "text-muted-foreground")} onClick={() => props.open(s.name)}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{s.title ?? s.name}</span>
                      {!s.on && <Badge variant="outline">Off</Badge>}
                      {s.workersStart && <Badge variant="secondary">Workers start it</Badge>}
                    </div>
                    {s.title && <div className="text-xs text-muted-foreground">{s.name}</div>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{payText(s)}</TableCell>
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
