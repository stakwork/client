---
description: "WORK BY PEOPLE on this box: a step that Stakwork's workers do (photograph something, scan a document page by page, check a page, answer a question), built here as a work page on stakwork/client; what the person decides, the page's tasks: block, the workflow an answer starts, the check, a results app when the person asks for one, trying the page here, and its tests (journeys)."
parent: Workflow Builder
---
Work by people: a step that PEOPLE do, such as photographing a shelf,
scanning a document page by page, or answering a question about a photo.
On this box that work goes to STAKWORK's workers. Stakwork keeps the
workers, who takes which task, paying them and support. This box says what
the work is, whether it is on and what it pays, checks the answers and does
something with them. The
`stakwork/client` package is the link. strut's own `task/*` steps are not
for this work.

## What is built in

- **Stakwork** (`stakwork/client/link`), the admins' page for this work.
  Work: each kind of work, with a switch to turn it on or off and what it
  pays, both set there.
  Tasks: each one, its pages and answer, with Mark OK and Send back, and
  this box's own tries, marked Practice. Spent: what the work cost, by
  month. Link: whether the link works.

Never build an app, a dashboard or a settings page of your own for any of
this, and never one that shows workers or their pay: workers show as a
label ("Worker 7f3a2c"), never by name, and Stakwork pays them. The person
reviews the work and looks at each answer on the Stakwork page.

## What the person decides

The person asking is usually not technical. Settle these in ONE message
before the build, each with the answer you would pick, so that "yes"
settles all of them. Leave out what their request already said.

- **What a worker does and hands in**: the photos (how many, of what) and
  the few questions they answer.
- **When there is work**: *each time a workflow asks* (one task for each
  item it runs on); *any time*, a worker starts one whenever they like; or
  *over time*, one piece of work a worker comes back to over hours or days
  (a document photographed a page at a time).
- **How an answer is checked**: by a check here (a model looks at it),
  by a person on the Stakwork page, or not at all.
- **What happens with an accepted answer**: what the workflow it starts
  does with it. The person sees every answer and its pages on the
  Stakwork page; build them an app of their own only when they ask for
  one (see "A results app").

Never ask who may take the work: Stakwork's staff decide that. Switching
it on and what it pays are the person's, on the Stakwork page, once it is
built (below).
Talk in their words: the work by what it is ("the scan"), never "lease",
"msat" or "skill".

## The work page

A WORK PAGE is an app on this box whose `app.yaml` says `worker:
stakwork/client` and lists the kinds of work it answers under `tasks:`.
Stakwork's workers use a copy of it that Stakwork's box keeps, so build it
for a worker on their phone, in their language (`useWords`).

```yaml
title: Document Scanner
description: Scan a document page by page on your phone.
icon: scan-text
worker: stakwork/client
permissions: [camera]
account:
  style: none
grants:
  steps: [stakwork/client/next, stakwork/client/save, stakwork/client/submit, stakwork/client/skip,
          stakwork/client/file, stakwork/client/history, stakwork/client/me, stakwork/client/list]
  sqlite: false
  automations: []
tasks:
  document-scan:
    title: { en: Scan a document, es: Escanear un documento }
    intro: { en: Scan every page, in order. Pages are saved as you go., es: Escanea cada página, en orden. }
    attachments: { types: [image/*], min: 1, max: 2000 }
    keep: true
    start: document-scan
    check: document-check
```

- `tasks:` says what each kind of work is: `title` and `intro` (a string,
  or one per language), `answer` (the answer's shape: `{ type: object,
  properties, required }`, its fields a worker fills in), `attachments`
  (`{ max, min, types }`), `keep` (over time), `start` (any time),
  `check` (the workflow that checks each answer), `tutorial` (how it is
  done, a few cards), `pick` (workers pick from a list), `live` (done live on
  a paired device here, such as a robot), `leaseSeconds` and
  `withinHours`. Never whether it is on, what it pays or who may take it:
  a page that says them is refused.
- Grant those eight worker steps, and never `withdraw`: workers take their
  pay out at Stakwork. Leave out the account corner (`account: { style:
  none }`).
- The page calls the kit's worker hooks (`App`'s "Worker apps"): over
  time, `useKept(type)` to start, save to and hand in a piece of work,
  `useKeptTask(lease)` for its pages, and `useCamera()` for each photo;
  otherwise `useTask(type)` and `submit`. A file of the task or the answer:
  `useTaskFileUrl`.
- **Publishing it declares its work to Stakwork.** New work arrives there
  switched off and unpaid, until the person switches it on and sets its
  pay on the Stakwork page. A refusal, or a link that is down, is the publish's error: read it,
  fix the page and publish again.

## The workflows

**Each time a workflow asks**: a `human` step whose `task` names the kind
of work, `show` what the worker sees (any JSON), and `files` the run's
files they may open. The run waits until an answer is accepted, then goes
on with the step's output: `answer`, `by` (the worker's label), `task`, and
`attachments`, the files handed in, in order, in the run's files.

**Any time, or over time**: `start:` names a workflow whose FIRST step is
the `human` step of that work, and nothing comes before it. Each accepted
answer starts one run of it, as the workflow's owner, with that step
answered at once. Set its owner (an admin of this box), or it cannot start.

**The check** is a workflow the page names (`check:`), which checks each
answer here before it is accepted and its worker paid. It is given
`{ skill, task, show, answer, attachments }` and says `{ ok, why? }`. A step of it brings the answer's
files into its run with `stakwork/client/answer-files { first? | paths? }`,
so a model step reads them (`attachments: "{{ files.attachments }}"`). Not
OK sends the answer back to its worker with `why`, theirs to fix and hand
in again: write `why` as what to do ("Start with the title page"). With no
check, the person marks each answer on the Stakwork page, or it is
accepted as it is handed in, as Stakwork's staff set it. `check: null`
takes a check off.

## A results app

Only when the person asks for one: what the answers became, as records of
their own (looked up by a field, or used by another app). Without one, the
Stakwork page shows every answer and its pages, and the start workflow
still keeps the pages in its run. It is an app of this box's admins
(`admin: true`), over nodes of the graph that the start workflow writes:

- The app declares the type under `data.graph.types` (`ScannedDocument: {
  page_count: number, scanned_by: string, workflow: string, run_id: string
  }`), grants the workflow (`grants.workflows`) and `graph/find` and
  `graph/changes`, and lists the nodes newest first (`useGraphChanges` to
  show a new one at once).
- The workflow writes one node an answer with `graph/create-node`, named by
  the answer's `task`, so a run started again writes it once.
- A graph write that fails answers its reason as text and does not fail
  the step. Follow it with a step that fails the run when nothing was
  written (`log` with `message: "{{ record.ref_id ? 'recorded' : null }}"`).
- Keep the files in the run's output, not on the node: the app opens them
  with `useRun` and `useRunFileUrl`.
- Show the worker by `by`, a label, never anything more.

## Try it here

An admin of this box who opens the work page here TRIES it, as a worker
would: the page is handed a try, marked practice and unpaid. Nothing of it
reaches Stakwork. Handed in, the check runs on it as on a worker's answer,
and sends it back or says OK; accepted, the workflow it starts runs with
it, and its `by` is `Practice`. A try shows in the Stakwork page's Tasks,
labelled Practice, and in a results app if there is one. Work a workflow
asks for has nothing to try here: its tests (below) try it. Anyone but an
admin is refused.

## Tests: journeys

A work page's tests are JOURNEYS (`App`'s "Journeys"; `Journey Tests` says
how a person runs them), written as any worker app's are. They play on a
throwaway copy of this box where the work is tried, as above: the
journey's worker tries it, the check and the workflows run, and nothing
reaches Stakwork. Write at least the main path and an answer the check
sends back.

```yaml
# journeys/scan-a-document.yaml
claim: A worker scans a three-page document and sends it, and it is accepted
layer: e2e
as: worker
viewport: phone
seed:
  task_types: [document-scan]
fakes:
  camera: [fixtures/page-1.jpg, fixtures/page-2.jpg, fixtures/page-3.jpg]
steps:
  - open: .
  - tap: Scan a document
  - expect: { text: [Start with the first page] }
  - tap: Scan pages
  - shoot: 3
  - tap: Done
  - expect: { text: [All pages saved] }
  - tap: Finish
  - tap: Send
  - expect: { text: [Accepted] }
```

- `seed.task_types` names the page's kinds of work. The check and the
  workflows named for them here go to the copy.
- With a results app, list it under `apps:` (the copy then has it, and
  the graph type the workflow writes), open it `as: admin`, and `check`
  what was recorded: `{ step: graph/find, config: { node_type: <its
  type>, count: true }, expect: { total: 1 } }`.
- A camera that stays open for the next page (`captureOrAction` with a
  Done action) needs `tap: Done` after `shoot`.
- `check` does not wait: put it after an `expect` that does. `graph/find`
  says `total` only with `count: true`.
- Work a workflow asks for: start that workflow on the copy,
  `seed.packages: { stakwork/client: { start: [<workflow>] } }`. Its
  `human` step is a try there, which the journey's worker takes.

A failing journey never stops a publish: it says what broke.

## Once it is built: what the person does

Say these in order, in a few lines. Point to the Stakwork page as an
artifact, `{ kind: "app", app: "stakwork/client/link" }`, while your
words name it ("Stakwork").

1. **Try it** on the work page here: scan a page, send it, and see it
   arrive in the Stakwork page's Tasks, marked Practice.
2. **Run its tests**.
3. **Switch it on and set what it pays**, on the Stakwork page's Work.
4. **Ask Stakwork who will do it.** Its staff choose who may take the
   work; until then, it waits for a worker.
