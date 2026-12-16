// A work page's TESTS: strut's journeys of the page (its `journeys/`), each a
// claim about it, and how each stands on the version live here: it passes,
// it fails (and where it stopped), it is out of date (its last play was of
// an older version), or it was never run. Read with strut's own
// `app/claims`, which plays nothing. Run plays them on a throwaway copy of
// this box with practice underneath (`run-tests`, followed with `test-run`):
// nothing reaches Stakwork.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useStrutClient } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { STEP, testWords, type Claims, type TestRun } from "../lib/view";
import { ErrorLine, Loading, Note } from "./bits";

const DONE = new Set(["success", "error", "cancelled", "failed"]);

export function PageTests({ app }: { app: string }) {
  const client = useStrutClient();
  const qc = useQueryClient();
  const key = ["stakwork", "claims", app];
  const claims = useQuery({ queryKey: key, queryFn: () => client.run<Claims>(STEP.claims, { name: app }) });
  const [runId, setRunId] = useState<string>();
  const start = useMutation({ mutationFn: () => client.run<{ runId: string }>(STEP.runTests, { app }), onSuccess: (r) => setRunId(r.runId) });
  const run = useQuery({
    queryKey: ["stakwork", "test-run", runId ?? ""],
    queryFn: () => client.run<TestRun>(STEP.testRun, { runId }),
    enabled: !!runId,
    refetchInterval: (q) => (q.state.data && DONE.has(q.state.data.status) ? false : 3_000),
  });
  const status = run.data?.status;
  const running = start.isPending || (!!runId && !DONE.has(status ?? ""));
  // A run that ended: read how the tests stand now.
  useEffect(() => {
    if (status && DONE.has(status)) void qc.invalidateQueries({ queryKey: key });
  }, [status]);
  const journeys = claims.data?.journeys ?? [];
  const passing = journeys.filter((j) => j.status === "supported").length;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">Tests</span>
        {journeys.length ? (
          <Badge variant={passing === journeys.length ? "secondary" : "outline"}>
            {passing} of {journeys.length} pass
          </Badge>
        ) : null}
        {journeys.length ? (
          <Button size="sm" variant="outline" className="ml-auto" disabled={running} onClick={() => start.mutate()}>
            {running ? "Running" : "Run"}
          </Button>
        ) : null}
      </div>
      {claims.error ? (
        <ErrorLine error={claims.error} />
      ) : !claims.data ? (
        <Loading />
      ) : !journeys.length ? (
        <Note>No tests yet.</Note>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {journeys.map((j) => (
            <li key={j.journey} className="flex flex-col gap-0.5 rounded-md border p-2.5 text-sm">
              <div className="flex items-start gap-2">
                <span className="min-w-0 flex-1 break-words">{j.claim}</span>
                <Badge variant={j.status === "refuted" ? "destructive" : j.status === "supported" ? "secondary" : "outline"}>{testWords[j.status] ?? j.status}</Badge>
              </div>
              {j.status !== "supported" && j.verdict ? <Note className="break-words">{j.verdict}</Note> : null}
            </li>
          ))}
        </ul>
      )}
      {start.error ? <ErrorLine error={start.error} /> : null}
      {run.data?.error ? <ErrorLine error={run.data.error} /> : null}
      {status === "success" && run.data?.notPlayed ? <Note>{run.data.notPlayed === 1 ? "1 test was not played." : `${run.data.notPlayed} tests were not played.`}</Note> : null}
    </div>
  );
}
