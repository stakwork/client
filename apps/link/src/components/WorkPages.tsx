// Work pages: each page of this box whose work Stakwork's workers do. Stakwork
// serves its workers a copy of the page, so what their calls on it did is
// counted on Stakwork's box: the copy it serves, and over the last day the
// calls and failures by step, and the warnings, each with what to fix; and,
// when Stakwork's box could not copy the page, why, in this box's words. Then
// the page's tests here (PageTests). In Stakwork's own admin page's style
// (Stat, Section, Table, Badge).
import { useQuery } from "@tanstack/react-query";
import { useStrutClient } from "@strut/kit";
import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { STEP, copyFailedText, fmtWhen, stepText, type PageWarning, type Skill, type WorkPage } from "../lib/view";
import { Empty, ErrorLine, Loading, Note, Section, Stat } from "./bits";
import { PageTests } from "./PageTests";

export function WorkPages(props: { skills: Skill[] }) {
  const client = useStrutClient();
  const pages = useQuery({ queryKey: ["stakwork", "work-pages"], queryFn: () => client.run<{ pages: WorkPage[] }>(STEP.workPages, {}), refetchInterval: 60_000 });
  const titleOf = (name: string) => props.skills.find((s) => s.name === name)?.title ?? name;
  return (
    <Section title="Work pages" aside={<span className="text-xs text-muted-foreground">Last 24 hours</span>}>
      {pages.error ? (
        <ErrorLine error={pages.error} />
      ) : !pages.data ? (
        <Loading />
      ) : pages.data.pages.length === 0 ? (
        <Empty>No work pages yet.</Empty>
      ) : (
        pages.data.pages.map((p) => <PageCard key={p.app} page={p} titleOf={titleOf} />)
      )}
    </Section>
  );
}

function PageCard({ page, titleOf }: { page: WorkPage; titleOf: (name: string) => string }) {
  const { copy, usage, here, copyFailed } = page;
  const newer = !copyFailed && !!copy && !!here?.publishedAt && here.publishedAt > copy.copiedAt;
  const warnings = usage?.warnings ?? [];
  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium">{page.title ?? page.app}</span>
          <Note>{page.skills.length ? page.skills.map(titleOf).join(" · ") : page.app}</Note>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {copyFailed ? <Badge variant="destructive">Couldn't copy</Badge> : null}
          {!copy ? (
            copyFailed ? null : <Badge variant="outline">Not copied yet</Badge>
          ) : warnings.length > 0 ? (
            <Badge variant="destructive">
              {warnings.length} {warnings.length === 1 ? "warning" : "warnings"}
            </Badge>
          ) : (
            <Badge variant="secondary">No warnings</Badge>
          )}
        </div>
      </div>

      {copyFailed ? (
        <p className="text-sm text-destructive" title={copyFailed.why}>
          Stakwork couldn't copy {copyFailed.version ? `your ${copyFailed.version}` : "this page"}: {copyFailedText(copyFailed.why)}.{" "}
          <span className="text-muted-foreground">{fmtWhen(copyFailed.at)}</span>
        </p>
      ) : null}

      {copy ? (
        <div className="flex flex-col gap-1 text-sm">
          <div>
            Workers' copy: <span className="font-medium">made {fmtWhen(copy.copiedAt)}</span> <span className="text-muted-foreground">({copy.version} at Stakwork)</span>
          </div>
          {newer ? <p className="text-amber-700 dark:text-amber-400">Your {here!.version} is newer. Workers get it the next time they open the page.</p> : null}
        </div>
      ) : (
        <Note>Workers use Stakwork's own work screen for now.</Note>
      )}

      {usage ? (
        <>
          <div className="grid grid-cols-3 gap-4 rounded-lg border p-4">
            <Stat value={usage.day.calls.toLocaleString("en-US")} label="Calls" note={usage.lastCallAt ? `Last at ${fmtWhen(Date.parse(usage.lastCallAt))}` : "None yet"} />
            <Stat value={usage.day.errors.toLocaleString("en-US")} label="Failures" note={usage.day.calls ? `${Math.round((usage.day.errors / usage.day.calls) * 100)}% of calls` : undefined} />
            <Stat value={warnings.length} label="Warnings" note="From Stakwork's box" />
          </div>
          {usage.types.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Step</TableHead>
                    <TableHead className="text-right">Calls</TableHead>
                    <TableHead className="text-right">Failures</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usage.types.map((t) => (
                    <TableRow key={t.type}>
                      <TableCell className="font-mono text-xs">{stepText(t.type)}</TableCell>
                      <TableCell className="text-right tabular-nums">{t.calls.toLocaleString("en-US")}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", t.errors > 0 && "font-semibold text-destructive")}>{t.errors.toLocaleString("en-US")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
          {warnings.map((w, i) => (
            <Warning key={`${w.kind}-${w.version}-${w.type ?? ""}-${i}`} warning={w} current={w.version === copy?.version} />
          ))}
        </>
      ) : null}

      {page.here ? <PageTests app={page.app} /> : null}
    </div>
  );
}

function Warning({ warning: w, current }: { warning: PageWarning; current: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-amber-500/40 p-3 text-sm">
      <div className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span className="min-w-0 font-medium break-words">{w.message}</span>
      </div>
      <p className="text-muted-foreground">{w.fix}</p>
      <Note>
        {w.type ? `${stepText(w.type)} · ` : ""}
        {w.times === 1 ? "once" : `${w.times} times`} · last {fmtWhen(Date.parse(w.lastAt))}
        {current ? "" : ` · an older copy (${w.version})`}
      </Note>
    </div>
  );
}
