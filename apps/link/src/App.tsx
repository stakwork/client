// Stakwork (stakwork/client/link): this customer's work at Stakwork, a
// simple version of Stakwork's own admin page for their work alone, built
// from that page's own parts (components/, copied from stakwork/stakwork
// apps/admin/src). Work (with each work page as Stakwork serves it to its
// workers: the copy, and what their calls on it did there), Tasks (each
// one's pages as a grid, its answer as fields, what the check here said,
// the run here; OK or Send back while it waits for this box's OK), Spent,
// and Link. Workers show by label, never by name.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useStrutClient, useToolInput } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { STEP, type State, type Status } from "./lib/view";
import { Count, ErrorLine, Loading } from "./components/bits";
import { Work } from "./components/Work";
import { WorkPages } from "./components/WorkPages";
import { Tests } from "./components/Tests";
import { TaskDetail, TaskList } from "./components/Tasks";
import { Spent } from "./components/Spent";
import { Link } from "./components/Link";

type Tab = "work" | "tasks" | "tests" | "spent" | "link";

export default function App() {
  const client = useStrutClient();
  const status = useQuery({ queryKey: ["stakwork", "status"], queryFn: () => client.run<Status>(STEP.status, {}), refetchInterval: 60_000 });
  const [tab, setTab] = useState<Tab>("work");
  const [task, setTask] = useState<string | null>(null);
  const [skill, setSkill] = useState("");
  const [state, setState] = useState<State | "">("");
  // A link opens it where it says (`?input=tab=tasks&task=<id>`), as Stakwork's own admin page does.
  const input = useToolInput<Record<string, string>>();
  useEffect(() => {
    if (!input) return;
    const to = input["tab"];
    if (to === "work" || to === "tasks" || to === "tests" || to === "spent" || to === "link") setTab(to);
    if (input["task"]) (setTab("tasks"), setTask(input["task"]));
    if (input["skill"]) setSkill(input["skill"]);
  }, [input]);
  const skills = status.data?.skills ?? [];
  const toCheck = skills.reduce((n, s) => n + (s.tasks?.checking ?? 0), 0);
  const testWarnings = skills.reduce((n, s) => n + (s.warnings?.length ?? 0), 0);
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Stakwork</h1>
        {status.data ? status.data.link.ok ? <Badge variant="secondary">Linked</Badge> : <Badge variant="destructive">Not linked</Badge> : null}
      </header>
      <ErrorLine error={status.error} />
      <Tabs value={tab} onValueChange={(v) => (setTab(v as Tab), setTask(null))}>
        <TabsList>
          <TabsTrigger value="work">Work</TabsTrigger>
          <TabsTrigger value="tasks" className="gap-1.5">
            Tasks {toCheck > 0 && <Count n={toCheck} warn label={`${toCheck} to check`} />}
          </TabsTrigger>
          <TabsTrigger value="tests" className="gap-1.5">
            Tests {testWarnings > 0 && <Count n={testWarnings} warn label={`${testWarnings} test warnings`} />}
          </TabsTrigger>
          <TabsTrigger value="spent">Spent</TabsTrigger>
          <TabsTrigger value="link">Link</TabsTrigger>
        </TabsList>
        <TabsContent value="work" className="pt-4">
          {status.data ? (
            <div className="flex flex-col gap-8">
              <Work
                skills={skills}
                open={(name) => {
                  setSkill(name);
                  setState("");
                  setTab("tasks");
                }}
                openTests={(name) => {
                  setSkill(name);
                  setTab("tests");
                }}
              />
              <WorkPages skills={skills} />
            </div>
          ) : (
            <Loading />
          )}
        </TabsContent>
        <TabsContent value="tasks" className="pt-4">
          {task ? (
            <TaskDetail id={task} skills={skills} onBack={() => setTask(null)} />
          ) : (
            <TaskList skills={skills} open={setTask} skill={skill} setSkill={setSkill} state={state} setState={setState} />
          )}
        </TabsContent>
        <TabsContent value="tests" className="pt-4">
          {status.data ? <Tests skills={skills} skill={skill} setSkill={setSkill} /> : <Loading />}
        </TabsContent>
        <TabsContent value="spent" className="pt-4">
          <Spent skills={skills} />
        </TabsContent>
        <TabsContent value="link" className="pt-4">
          {status.data ? <Link status={status.data} /> : <Loading />}
        </TabsContent>
      </Tabs>
    </main>
  );
}
