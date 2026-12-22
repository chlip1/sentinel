# The task queue

Work for the agents is planned ahead and starts by itself when its time comes: after the tasks it depends on, not
before a given time, when there is a free place and while the Mac and the Claude subscription have room. You do not have
to come back and hand out the next step.

<table>
  <tr>
    <td width="70%"><img src="screenshots/desktop-queue.webp" alt="The queue view on the whole screen: lanes Working, Queued, Waiting for…, Blocked and Done today, with the lines from a waiting task to the two tasks it runs after" /></td>
    <td width="30%"><img src="screenshots/phone-queue.webp" alt="The queue on an iPhone, with the Queue tab in the tab bar" /></td>
  </tr>
</table>

## States

| State         | Shown as                 | What it means                                                                                            |
| ------------- | ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `running`     | Pracuje (Working)        | the agent works                                                                                          |
| `queued`      | W kolejce (Queued)       | ready, waits for a free place, or for memory, the processor or the subscription limit (the reason shows) |
| `waiting`     | Czeka na… (Waiting for…) | waits for the tasks in `after`, or for its `notBefore` time                                              |
| `blocked`     | Zablokowane (Blocked)    | a task in `after` failed, was stopped or interrupted; waits for you                                      |
| `done`        | gotowe (done)            | ended with success                                                                                       |
| `failed`      | błąd (failed)            | ended with an error                                                                                      |
| `stopped`     | zatrzymane (stopped)     | cancelled by you or the brain                                                                            |
| `interrupted` | przerwane (interrupted)  | its process ended without a result, e.g. it was killed while Sentinel was off                            |

```mermaid
stateDiagram-v2
  [*] --> waiting: after / notBefore
  [*] --> queued
  waiting --> queued: what it waits for is done
  waiting --> blocked: a task in after did not succeed
  blocked --> waiting: that task is retried
  blocked --> queued: "run anyway"
  queued --> running: a free place, enough memory and limit
  running --> done
  running --> failed
  running --> interrupted
  queued --> stopped: cancel
  waiting --> stopped: cancel
  blocked --> stopped: cancel
  running --> stopped: cancel
  failed --> queued: retry
  stopped --> queued: retry
  interrupted --> queued: retry
```

Among the ready tasks the higher `priority` (−9 to 9, 0 by default) starts first, then the order they were planned in.
Moving a task in the view gives it the priority of its new neighbours.

## Planning a chain

The brain has these tools ([`core-tools.ts`](../packages/mcp/src/core-tools.ts)):

| Tool                | What it does                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `task_start`        | one task; besides the agent and the prompt: `after` (ids), `priority`, `notBefore`, `onFailure` |
| `task_plan`         | a whole plan at once: tasks with their own keys and `after` naming keys or existing ids         |
| `task_queue`        | the lanes, each task with the reason it waits                                                   |
| `task_cancel`       | cancels a task; `with_dependents` also the tasks that wait for it                               |
| `task_reprioritize` | sets the priority                                                                               |
| `task_retry`        | runs a failed, stopped or interrupted task again under the same id                              |

Its instructions say to plan multi-step work whole, as a plan in the queue, instead of starting one step and promising
to do the rest later. A plan for “A, then B and C side by side, then D”:

```json
{
  "title": "Release 2.1",
  "tasks": [
    { "key": "A", "agent": "coder", "title": "Fix the total", "prompt": "…" },
    { "key": "B", "agent": "writer", "title": "Changelog", "prompt": "…", "after": ["A"] },
    { "key": "C", "agent": "scout", "title": "Payment fees", "prompt": "…", "after": ["A"] },
    {
      "key": "D",
      "agent": "writer",
      "title": "Release notes",
      "prompt": "…",
      "after": ["B", "C"],
      "onFailure": "block"
    }
  ]
}
```

The plan is checked whole before anything is created: unknown agents and projects, repeated or unknown keys and cycles
(`A → C → B → A`) reject it. At most 30 tasks. The answer gives the task id for every key, so a later task can run after
one of them.

`onFailure: "block"` (the default) leaves a task blocked when something it runs after did not succeed; `"continue"`
starts it anyway once that task has ended. Retrying the failed task makes the blocked ones wait for it again.

The same goes over HTTP for scripts: `POST /api/tasks`, `POST /api/plans`, `GET /api/queue`,
`POST /api/tasks/:id/cancel` (`{ "withDependents": true }`), `/priority` (`{ "priority": 2 }`) and `/retry`.

## What you see

- **The Kolejka (Queue) tab** in the right panel and in the phone's tab bar. Lanes: Pracuje, W kolejce, Czeka na…,
  Zablokowane and Zrobione dziś (done today). A card shows the agent, the title, the reason it waits, the tasks it runs
  after (“po:” with their state), the plan, the priority, the attempt and its clock. Pointing at a card lights up the
  tasks it depends on and those that depend on it, with lines between them. Use ⤢ for all lanes side by side.
- **Actions:** cancel (×), raise the priority (+), move up and down (↑ ↓, Alt+arrow, or drag on the desktop), run a
  blocked task anyway (▶) and retry a failed one (↻).
- **The agent cards** above the conversation and the points on the planet show waiting tasks too, dimmed, with the
  reason; when more wait than fit, the last card opens the queue.
- **Notifications** on the Mac and the phone when a whole plan has ended (“Plan skończony” or, with failures, “Plan
  stanął”), and when something is blocked (“Zablokowane w kolejce”), unless you stopped the task yourself. A step of a
  plan that succeeds only shows a toast and goes into the work log; failures are announced as before.

## Limits and the resource guard

`maxParallel` (5 by default) is how many agents work at once. The setting **Agenci naraz** (Agents at once, 1–10) in
the window overrides it and is kept in `data/settings.json`.

A ready task also waits, with the reason on its card, while:

| Key in `queue`    | Default | Holds the queue when                                                                                                      |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------------------------- |
| `minFreeMemory`   | `10`    | free memory falls below this share (%), or macOS reports critical memory pressure                                         |
| `maxLoadPerCore`  | `3`     | the 1-minute load average per processor core is above this                                                                |
| `maxLimitPercent` | `90`    | a Claude subscription limit is used at least this much and has not renewed yet ([limits](configuration.md#claude-limits)) |

`0` turns a check off. Memory is read with `sysctl kern.memorystatus_vm_pressure_level kern.memorystatus_level` on a
Mac, `/proc/meminfo` on Linux and the free memory on Windows; Windows gives no load average. The checks only hold back
agents that have not started; nothing that runs is stopped.

## A restart of the server

Each agent runs as a process of its own (`detached`) and writes its stream-json into `data/workers/<id>.jsonl`, not into
a pipe of the server. The task keeps the process number. When the server starts again:

- a task that was **running** and whose process still runs, with `sentinel-<project>-<id>` on its command line (so a
  reused process number does not count), is **followed again**: its log is read from the file and the server learns of
  its end by checking the process every two seconds. Nothing is started a second time;
- a task whose process has **ended in the meantime** takes its result from the file (`done` or `failed`), or becomes
  `interrupted` when there is none, and is announced;
- **queued, waiting and blocked** tasks stay as they were and start when their time comes.

Before this version an agent wrote into a pipe of the server: a restart cut that pipe, the task was marked `przerwane`
(interrupted) and the agent usually died on its next line of output, leaving its work half done. Tasks waiting in the
queue were marked interrupted too.

`sentinel stop` therefore leaves working agents running; the next start finds them. To stop an agent, cancel it.

## Safety

The queue only decides when a task starts. Every agent starts the same way as before: in its repository or its own git
worktree, with the commands it may not run (`git push`, `--send`, `npm run publish`, `tofu apply`, `terraform apply`)
blocked for every shell, and with the rules that forbid deploying, publishing and sending messages
([security](security.md#what-the-brain-and-the-agents-may-do)). A plan cannot carry an [approval](approvals.md): those
still need your signature for each request.
