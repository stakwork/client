# stakwork/client

The strut package a Stakwork customer runs on their own Stadeum. A `human`
step there names one of their skills; this package hands the task to
Stakwork's box, where a worker takes it, and brings the answer back. The
plan is `customers.md` in stakwork/stakwork, and the calls between the two
boxes are its `customers-contract.md`.

## What it does

- **`declare`**: an app here that says `worker: stakwork/client` is a work
  page for Stakwork's workers. When it is published, its `tasks:` block
  goes to Stakwork (`declare-work`), where new work is the customer's,
  switched off and unpaid until this box's admins switch it on and set its
  pay on the page (below), and
  Stakwork's box lists the page, so it serves its workers a copy. A
  refusal there, or a link that is down, fails the publish, saying why.
  The page grants the worker steps under its `worker:`
  (`stakwork/client/next`, `submit`, …). For Stakwork's workers they run on
  Stakwork's box, which keeps a copy of the page; here they are a try (see
  Practice, below). Each kind of work is kept here too, as the page wrote it,
  with the workflows it names (below); its `check` stays here alone.
  A box with no record for Stakwork's box at all (a journey's copy of this
  one) keeps the work here alone, and the publish goes on.
- **`ask`** (strut's `human` step): hands the task to Stakwork (`hand-out`),
  with the run's files the step names, and the run waits. A skill that
  isn't the customer's fails the step, saying why. If Stakwork can't be
  reached, the run keeps waiting and the check-in tries again.
- **`changed`**: Stakwork's box calls it as its account here (`stakwork`)
  whenever one of the customer's tasks changes. It reads Stakwork's
  `changed` and acts on each task:
  - **an answer waiting for OK**: if its work page names a check, the
    check runs (`stakwork/client/check`) and its verdict goes
    to Stakwork's `review`; without one, the customer marks it on the
    Stakwork page;
  - **accepted**: the answer's files are saved in the run that asked, and
    the run goes on with the answer. For work a worker starts, the skill's
    workflow here starts as its owner, and its first `human` step is
    answered at once;
  - **ended without an answer**: the run's `human` step fails, saying why.
- **`cancel`**: a cancelled run cancels its task on Stakwork.
- **Check-in**: every minute, reads what changed since the last look, in
  case a call from Stakwork was missed.
- **Practice** (`provides.worker`: `next`, `save`, `submit`, `skip`, `file`,
  `history`, `me`, `list`; `steps/_practice.ts`): this box's admins try a
  work page here as a worker would, and nothing reaches Stakwork. Nobody on
  this box is one of Stakwork's workers, so every worker call here is a try.
  - A try is handed out in the kit's shape, marked `practice` and unpaid,
    for work saved as it goes and work a worker starts, asked for by name.
    Work this box's workflows ask for has nothing to try here.
  - Handed in, it is held to the declared answer and file rule. The kind of
    work's check here runs on it, as on a worker's answer: OK accepts it,
    not OK sends it back with why, and the page shows it as a worker sees
    it. With no check it is accepted as it is handed in.
  - Accepted, the workflow the work starts runs with it, and its worker
    (`by`) is `Practice`.
  - Anyone but an admin may try nothing: `me` says `new`, and `next` is
    refused. A try earns nothing: no balance and no withdraw.
- **Tests: a page's journeys** (`provides.journey`: `journey-read`,
  `journey-seed`). A work page's tests are strut's journeys
  (`journeys/*.yaml` beside its `app.yaml`), written as any worker app's are:
  `as: worker`, `seed.task_types` naming its kinds of work, a fake camera,
  `check` on what its workflow recorded. Strut plays them on a throwaway copy
  of this box, with no link to Stakwork, and practice underneath:
  - `journey-read`, on this box: each kind of work the journey names, as a
    page here declares it, with its check and start workflows, which go to
    the copy too, as do the workflows the journey starts
    (`seed.packages.stakwork/client.start`);
  - `journey-seed`, on the copy: sets them up there, and lets the journey's
    invited people try the work as an admin does;
  - on the copy a run's `human` step is a try too: the journey's worker
    takes it with `next`, and its accepted answer goes on in that run, by
    `Practice`.
- **Live work** (`live: true` in a page's `tasks:`): work done on a device
  paired with an app here, such as a robot somebody drives free. The `human`
  step names it, `show: { device: <its id>, … }`; the id stays on this box.
  The device calls `stakwork/client/live-ticket` as itself (its app lists
  that step under `hosts.device.steps`) and gets the room of the Stakwork
  worker who has its task now, each turn another room, until the task ends.
  No other device, and no person here, is given it.
- **The page, "Stakwork"** (`stakwork/client/link`): a simple version of
  Stakwork's own admin page, built from that page's own parts (copied into
  `apps/link/src/components`), for this customer's work alone, read through
  the link. Workers show by label, never by name.
  - **Work**: each kind of work at Stakwork, a switch to turn it on or off
    and what it pays per page or per answer, both set here (`set-work`;
    who may take it stays Stakwork's staff's), and how many of its tasks
    wait for a worker, are in progress, and wait for this box's OK. Under it, **Work
    pages**: each work page of this box as Stakwork serves it to its
    workers (`work-pages`). Stakwork keeps a copy of the page, so what
    workers' calls on it did is counted on its box: the copy they get (and
    a note when the version here is newer), and over the last day the
    calls, failures by step, and the warnings strut gave, each with what to
    fix. Then each page's **Tests**: its journeys, each as it stands on the
    version here (passes, fails and where it stopped, out of date, or not
    run), read with strut's own `app/claims`, and Run, which plays them on
    a throwaway copy of this box with practice underneath (`run-tests`
    starts strut's `journeys` workflow, `test-run` follows it). The page
    grants no workflow of strut's, so a box without one still installs it.
  - **Tasks**: newest first, fifty to a page. One opens to its answer as
    labelled fields (nothing when it is empty), its pages as a grid of
    numbered thumbnails that open large with previous and next, what the
    check here said, and the run here it belongs to. One that waits for
    this box's OK has Mark OK, and Send back with a reason. A thumbnail is
    the page's small copy (at most 360 px), read through the link
    (`task-file { small }`), so fifty pages are never fifty full pictures.
    This box's own tries are among them, marked Practice and read here
    (`StakworkClientPractice`): they never reach Stakwork, and their check,
    or none, decides them.
  - **Spent**: what the work paid Stakwork's workers, by month.
  - **Link**: whether the link works, and Disconnect.

  On a box not linked yet the page is Connect alone (The link, below).

## Jamie's guide

`concepts/Stakwork Work.md`, a Concept page under Workflow Builder, so the
Jamie on every customer's box knows how to build work for Stakwork's
workers: what the person decides, the work page and its `tasks:` block, the
workflow an answer starts, the check, a results app over graph nodes when
the person asks for one, trying the page here, and its tests (journeys).

## A skill's workflows here

The work page names both in its `tasks:` block, and `declare` keeps them
here. One named on the Stakwork page before work pages named them still
runs while the page names none.

- **A check** (`check:`) is given `{ skill, task, show, answer,
  attachments }` and says `{ ok, why? }`. A step of it brings the answer's
  files into its run with `stakwork/client/answer-files { first? | paths?
  }`, the same step Stakwork's own judges have. Stakwork's box is never
  told it. `check: null` takes it off.
- **The workflow an answer starts** (`start:`) begins with the `human` step
  of that skill, and every other step comes after it.

## The link

Two person tokens that open only apps link the boxes both ways:

- here, the peer `stakwork` holds a token for the customer's account on
  Stakwork's box;
- on Stakwork's box, the customer's peer record holds a token for the
  account `stakwork` here. It opens every app here but an admin's, for
  Stakwork to copy the work pages.

Fleet makes the link for a box it runs, and renews it. On any other box an
admin opens the Stakwork page and presses **Connect** (`steps/_connect.ts`):

1. `connect` asks Stakwork, through its public workflow
   `stakwork/stakwork/connect`: the company, this box's address, whoever
   pressed, and a token for the account `stakwork` here. That one opens this
   package's page alone, where that account may only say that a task changed
   and answer this request, and it lasts 30 days, as the request does.
2. The page says it waits. Stakwork's staff press Approve, and their box
   calls `connected` here with a token for their door good for ten minutes.
3. `connected` makes both lasting tokens at once, each good for a year. The
   page turns into the work. Refused, it says so, and Connect is there again.

The check-in renews such a link halfway through its year. The box needs an
https address Stakwork can reach, and a strut that lets this package keep its
peer link (`requires: peers`).

## On a customer's box

A customer's box follows the branch `stable` by subscription, set up as the
box's admin, who then owns this package's workflows:

```bash
curl -s -X PUT "$STRUT/packages/subscriptions/stakwork-client" -H "authorization: Bearer $KEY" -H "x-strut-actor: <the admin's account>" -H "content-type: application/json" -d '{"ref":"git+https://github.com/stakwork/client@stable"}'
```

The box reads the branch every 10 minutes and installs a new commit as one
install; a branch moved back is a roll back. A box that installed the package
by hand is taken over by the subscription's first sync. A test box may follow
`main` instead.

`stable` moves to a commit of `main` whose checks passed: the promote workflow
(Actions, promote, Run workflow), or stadeum's `scripts/promote.sh client`,
which must make any move across a change to `.github/workflows/`.

## Checks

```bash
STRUT_DIR=../strut STAKWORK_DIR=../stakwork npm test
```

```bash
STRUT_DIR=../strut npm run typecheck
```

`npm test` runs `client.test.ts`: two struts in one process, Stakwork's
package on one and this one on the other, linked as above. CI picks the
branch of strut and of stakwork/stakwork with the pull request's branch
name when there is one, else `main`. Reading stakwork/stakwork, which is
private, takes the secret `STAKWORK_TOKEN`.
