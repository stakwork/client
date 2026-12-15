// Spent: what this customer's work paid Stakwork's workers, by month (UTC),
// as Stakwork's own admin page shows a customer's.
import { useQuery } from "@tanstack/react-query";
import { useStrutClient } from "@strut/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { STEP, fmtSats, monthText, type Skill, type Spent as SpentRead } from "../lib/view";
import { Empty, ErrorLine, Loading, Section } from "./bits";

export function Spent(props: { skills: Skill[] }) {
  const client = useStrutClient();
  const spent = useQuery({ queryKey: ["stakwork", "spent"], queryFn: () => client.run<SpentRead>(STEP.spent, { months: 12 }) });
  const titleOf = (name: string) => props.skills.find((s) => s.name === name)?.title ?? name;
  return (
    <Section title="Paid to workers" aside={spent.data && spent.data.months.length > 0 ? <span className="text-sm text-muted-foreground tabular-nums">12 months: {fmtSats(spent.data.msat)}</span> : undefined}>
      {spent.error ? (
        <ErrorLine error={spent.error} />
      ) : !spent.data ? (
        <Loading />
      ) : spent.data.months.length === 0 ? (
        <Empty>Nothing paid in the last 12 months.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead title="UTC">Month</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead className="text-right">Answers</TableHead>
                <TableHead>By work</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {spent.data.months.map((m) => (
                <TableRow key={m.month}>
                  <TableCell className="font-medium">{monthText(m.month)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{fmtSats(m.msat)}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.answers.toLocaleString("en-US")}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{m.skills.map((k) => `${titleOf(k.skill)}: ${fmtSats(k.msat)} (${k.answers.toLocaleString("en-US")})`).join(" · ")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Section>
  );
}
