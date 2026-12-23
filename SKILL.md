---
name: paperfolk-rehearse
description: Pre-launch dress rehearsal. Use it when the team asks "what happens if we hand the product to these customers tomorrow?". Runs a code pass (Arm A), blind customers in a browser over two acts (Arm B) and the stage manager's triage, and ends with a one-page launch report whose verdict is computed by `paperfolk check`.
---

# Paperfolk · pre-launch dress rehearsal

The question it answers: **"what happens if we hand the product to these customers
tomorrow?"** — with the agents the team already uses and no extra API key.

You are the **stage manager**: you set up the rehearsal, send in the blind customers,
triangulate what they report and write `report.json`. **You don't decide the verdict**:
`paperfolk check` computes it. The `paperfolk` CLI never calls a model or opens a browser;
you do that with your own tools.

If `paperfolk` is not on PATH, run the commands below with `npx` (for example,
`npx paperfolk seal --dry-run`).

## Non-negotiable rules

1. **Blindness.** A blind customer only sees their task in business language, the URL and
   their credentials. Never the repo, the database, `rehearsal.yaml`, `arm-a.md`, `bets.md`,
   other sheets or your notes.
2. **No leading probes.** The task says what the customer wants to get done, not what to
   test. Forbidden: "try reloading halfway through", "check whether button X…", screen
   names, routes, selectors or the bug you suspect.
3. **Official channels only.** Accounts and starting data are created through the product's
   own UI or official API. **No business `INSERT`s in SQL**: in MenuDeck, sales inserted
   through SQL left "Most ordered" stale, and it looked like a bug.
4. **The state reader is read-only** (`read_only: true` in `rehearsal.yaml`).
5. **Seal before you look.** Sheets, bets and Arm A are sealed (`paperfolk seal`) before any
   customer opens a browser; `snapshot` refuses to run without a seal. If you change
   anything sealed, `check` catches it (this guards against accidents, not against someone
   forging the files on purpose).
6. **Every claim carries evidence** that exists: a screenshot on disk, a snapshot, a diff or
   a `file:line`. No evidence, no finding.
7. **Label every intervention.** If you unblock a customer between acts, take the snapshot
   with `--after-intervention` and mark the affected promise (or, if none is affected, the
   finding) `after_intervention`. A rescue doesn't erase the original failure, and that
   snapshot can't verify what the customer did: cite the diff that starts at it
   (`S_1b → S_2`), not the one that ends at it.
8. **Say what wasn't tested.** `untested` is a valid outcome; there is no such thing as
   "green" without a scope.

## Phase 0 · Prepare

1. If you were given a new kit (`rehearsal.yaml` but no `seal.json` or `report.json`), or are
   resuming this same unfinished rehearsal, continue in that folder without running `init`.
   For any other rehearsal, create a new folder: `npx paperfolk init`, or
   `npx paperfolk init --out <new-folder>` if `paperfolk-rehearsal/` already exists.
   Never reuse a finished rehearsal's folder or run `init --force` on it.
   Add the actual rehearsal folder path to the repo's `.gitignore`: the rehearsal record
   is private.
2. With the team, write **one sheet per customer** in `sheets/` (copy `sheet-1.yaml`): who
   they are; their starting point (empty account, preloaded…); roles and devices (`desktop`,
   `tablet` or `mobile` — one person with two devices is two roles but a single blind
   customer who switches viewport; if the sheet says "mobile or computer", pick one and say
   so in `profile`); the **promises sold**, each with a stable `id` and
   `critical: true|false`; and the **Day 1** and **Day 2** tasks in business language. Write
   one observable outcome per promise, and avoid absolutes ("never", "whatever they do")
   unless that is literally what was sold. Set
   `mutates_state: true` on every promise that writes data (sign-up, sold out, deletion…):
   `check` won't accept screenshots alone as proof for it. If the state reader returns several
   customers, give each sheet its `state_root` (`accounts[id=harbor-tavern]`): `check` then
   rejects a diff or snapshot from outside it. Across the sheets, include:
   - at least one empty account: it's the sheet that pays off most. If there isn't one, don't
     fake it: declare it under `untested` in the report;
   - at least one data set the team has not used while building: the usual one hides gaps;
   - when a feature ends in a signature, a confirmation or a publication, one hurried customer,
     someone who presses the main button without reviewing. Describe the person in `profile`,
     not what to test.
3. Fill in `rehearsal.yaml`: the product, `revision` (the exact commit), `repo` (a checkout
   **clean at `revision`**: `git worktree add` — or `git archive`, and the report will warn
   that the commit can't be verified — never a dirty checkout on another branch; for several
   repositories use `repos: { backend: …, web: … }` and cite `backend/…`, `web/…`), the state
   reader (`label_field: name` for readable diffs) and the teardown. If you are rehearsing
   **a change to something already live**, add `baseline`: its `revision` (what customers use
   today; ask, don't assume the main branch) and a clean checkout of it in `repo` or `repos`.
   Validate with `paperfolk seal --dry-run` before moving on: it writes nothing.
4. Ask the owner for their **bets** in `bets.md`: what they think will break, what will work
   and what can't be tested. Bets are optional: if the owner doesn't provide them before the
   seal, **delete** `bets.md` and say so in your reply; never seal the template (`seal` and
   the report would flag it).

## Phase 1 · Arm A: code only (no browsers)

A subagent reads the repo against the sheets and writes `arm-a.md`: for each promise, what
code backs it and what risk it sees, with a full `file:line` from the root of `repo` (or with
the `repos` prefix). It runs nothing and doesn't read `bets.md`. **Verify every serious claim
yourself** by opening the cited line: subagents have claimed false things.

Then run `paperfolk seal`. From here on, the sheets, `rehearsal.yaml`, `bets.md` and
`arm-a.md` are frozen (SHA-256 in `seal.json`) — these are the frozen bets. If you really
have to change them, `paperfolk seal --force` keeps the previous seal in `history`.

## Phase 2 · Environment

1. Bring up a **disposable** environment (never production) with all its processes: API,
   web, workers, queues, cron. Note every PID, container and port you create. If a remote
   demo is already running, follow "Remote environment" under Variants.
2. Give each account its own origin if they would share cookies (`c1.lvh.me`, `c2.lvh.me`…):
   on `localhost`, sessions overwrite each other. The product's admin panel and public site
   can also share a cookie on `localhost`, so give them separate origins too.
3. Create the accounts and their starting point **through official channels** (UI or API).
4. Copy `snapshot.example.sh` to `snapshot.sh` and adapt the query: JSON with one collection
   per business entity and a stable `id` on every item. The reader must **also see what
   guests don't** (inactive, draft, hidden items): a reader built on the public API turns a
   failed sign-up into "0 sign-ups" and can't tell deleted from hidden. Don't change it
   midway: `check` rejects citing snapshots taken by different readers.
5. Smoke test: before `S_0`, run the most important journey end to end, background jobs
   included, with separate test data that does not alter the customers' starting point. Also
   take one screenshot of each account on its device. Then run `paperfolk snapshot S_0`.

## Phase 3 · Blind customers in two acts

One subagent per sheet and role, **in parallel**, each with its own browser (Playwright, or
whatever your harness provides) at its sheet's viewport. Give each one only this:

```text
You are <role> at <customer>. <starting point in one sentence>.
Today you want to: <Day N tasks, exactly as on the sheet>.
Sign in at <URL> as <username>/<password>. You have no access to the code or to support.
Work the way that person would. Keep a diary at <path>: what you tried, what worked, what
didn't and why, with a screenshot at every step that matters (save them in <screenshots
folder>). Don't make up anything you didn't see.
End the diary with a section headed exactly "## Complaints" (in English, whatever language
you write in); nothing goes after it. List anything that failed, confused you or made you
distrust the product, one complaint per number, numbered 1., 2., 3.… at the left margin.
Indent any extra lines of a complaint and use bullets, not numbers, for its steps. If there
was nothing, write only None.
```

The customer works in their own box (e.g. `/tmp/work-C1` — use a neutral name that doesn't
give away the rehearsal), not in the rehearsal
folder; ask for `diary-day<N>.md` and `screenshots/` at the root of the box. At the end of
each act, **you copy** their diary to `diaries/<sheet>-day<N>.md` and their screenshots to
`screenshots/<sheet>/` inside the rehearsal folder: `check` only accepts screenshots stored
there that are real images. If a sheet has several customers, add the role
(`C1-day1-waiter.md`).

1. **Act 1 (Day 1).** When it ends: `paperfolk snapshot S_1 --diff S_0`.
2. **The stage manager's night.** Read the diaries and the diff. If a customer got stuck and
   Day 2 would make no sense, **unblock them through official channels**, the way support
   would, write it down and take `paperfolk snapshot S_1b --diff S_1 --after-intervention`.
   If business time has to pass (sales, tomorrow's bookings), create it through official
   channels and say so. Any `--after-intervention` snapshot requires at least one promise or
   finding marked `after_intervention` in the report.
3. **Act 2 (Day 2).** The same customer, with their Day 1 session and notes, gets the Day 2
   tasks. When it ends: `paperfolk snapshot S_2 --diff S_1b` (or `--diff S_1` if there was no
   intervention). If you're missing a diff between two existing snapshots,
   `paperfolk snapshot <tag> --diff <previous>` just recomputes it.

**Before ending a customer's session**, check that each diary has its `## Complaints` section
in the format above; if not, ask that customer to fix it. If they are gone, correct only
unambiguous numbering, headings or indentation and keep their words: never invent complaints
or write `None` for them. If content is missing, recover the customer or repeat the act;
otherwise leave the rehearsal unfinished.

## Phase 4 · Skeptical triage, report and teardown

1. **Triage.** Every customer complaint is a _candidate_. It's confirmed only by the browser
   **and** either state (snapshot/diff) **or** code. **Check the diary against its own
   screenshots** before believing it: if they disagree, the screenshot wins; if there's no
   screenshot of the step, it's an unconfirmed candidate. Actively look
   for the innocent explanation: an environment artifact (worker not started, data inserted
   via SQL, shared cookie, outside service hours) or a false positive (two adjacent tables
   aren't overlapping tables). Anything unconfirmed goes under `dismissed`, never up top.
   Every confirmed finding has a `severity`: `blocker` (it prevents the promise named in
   `promise`, which must then be `failed` or `after_intervention` with the same blocker as
   the finding's `area`) or `friction` (it's hard, but the promise is kept). A customer with
   `area: delivery` findings can't come out as a plain `ship`: write the guidance or setup
   under `delivery_conditions`. `promise` is optional on a `friction` finding that doesn't
   touch any promise sold. Cite every listed complaint as `<diary>#<number>` (`C1-day2#3`) in
   the `complaints` of a finding or a dismissed item (if it is true but intended, or never
   promised, use `false_positive` and explain it in `reason`). `check` rejects the report while
   one is cited nowhere, but it can't tell whether the triage is right or the list complete:
   read the whole diary and triage the problems it tells too, listed or not. It warns when a
   complaint is dismissed only in another customer's sheet. Before leaving a promise
   `verified` when a finding names it, read both again. With `state_root`, a finding about data
   leaking between customers goes under the affected customer, or is proven by a screenshot or
   code.
   **With a `baseline`, find the `origin` of every finding**, frictions included: repeat the
   failing step on the live revision in a disposable environment, or read that revision's code.
   Never write to production. It is `existing` if the live version does the same, `new` if it
   doesn't (also when that part is not there yet). Give a one-sentence `reason` and `evidence`
   from the live version: a screenshot of it, or a `file:line` in the baseline checkout. If you
   couldn't check, leave it out: "We don't know" is a valid answer, a guess is not.
2. **The state of every promise** on every sheet:
   - `verified`: the customer got it done and the evidence backs it up. When the evidence
     doesn't cover the whole promise, write what it doesn't cover in `note` — `report.html`
     shows it beside the promise. Keep `note` for limits that leave the essential part proven.
     If an essential part of a promise was seen not to work, it is `failed`. If an essential
     part was never tested, it is `untested`: say what did work and what is missing in
     `reason` (`untested` takes no `note`).
   - `failed` + `blocked_by`: `product` (the code has to change), `offer` (what was sold
     doesn't exist that way) or `delivery` (guidance or setup would fix it, but the remedy
     wasn't tested during the rehearsal).
   - `after_intervention` + `intervention.type`:
     - `delivery_setup`: the remedy is ordinary delivery setup and **was tested** (e.g.
       filling in the restaurant's phone number on the public page unblocked groups of 9+).
       It becomes a delivery condition.
     - `rescue` + `blocked_by` (`product`/`offer`): support did what the customer couldn't.
       The blocker carries over.
   - `untested` + `reason`: there was no way to test it (clock, messaging channel, offline,
     another device…). It shows up in the report's "Not tested" section on its own: don't
     repeat it in `untested[]`, which is for things that are **not** on the sheets.
   - A `verified` promise (or an `after_intervention` one via `delivery_setup`) with
     `mutates_state: true` cites a `diff` with a `change` (as precise as possible:
     `wines[id=324144].vintage`, not `wines`, which almost always changes with several
     customers) or a `snapshot` whose `field` has a different value than in `S_0`. If the
     reader truly can't see it, explain why in `no_reader`: it shows up as a notice in the
     report.
3. Write `report.json` (see below) and run `paperfolk check`. Only exit code `2` is an error
   to fix; `1` (some customer is `do_not_ship`) and `3` (some customer is
   `insufficient_evidence`) are valid verdicts. **Don't massage states to change the
   verdict.**
4. Run `paperfolk report` → `report.html`. Open it and review it on desktop and on mobile.
5. **Teardown.** Run the `teardown` list from `rehearsal.yaml`, kill by PID whatever you
   started, bring down containers and check that nothing is left (ports, processes, test
   accounts). Say so in your final reply.

### How `check` computes the verdict (per sheet)

| If…                                                                                       | Verdict                       |
| ----------------------------------------------------------------------------------------- | ----------------------------- |
| a critical promise is `failed` by `product`/`offer`, or `after_intervention` via `rescue` | `do_not_ship`                 |
| otherwise: a critical one is `untested`, or `failed` by `delivery` with no tested remedy  | `insufficient_evidence`       |
| otherwise: any `delivery_setup` or `delivery_conditions`                                  | `ship_with_help`              |
| otherwise: every critical promise is `verified`                                           | `ship` (for what was tested)  |

Non-critical promises never block or make the evidence insufficient, even with a blocker
finding: they appear in the report and under "Fix first". If a blocker on a non-critical
promise would really prevent shipping, that promise should have been critical, and that's
decided on the sheet before sealing. A `delivery_setup` on any promise still adds its
condition. If you write a `written_verdict` that doesn't match the computed one, `check`
fails and tells you why. Exit codes: `0` ship (with or without help), `1` some customer is
`do_not_ship`, `3` some customer is `insufficient_evidence`, `2` the report is invalid,
something sealed changed, a snapshot predates the first seal or a diff runs backwards.

With a `baseline`, `check` also answers "Does this change make anything worse?", which changes
neither the verdicts nor the exit code: **Yes** with any `new` finding; otherwise **We don't
know** while a finding has no checked origin, a failed or rescued promise has no `blocker`
finding that explains it, or a critical promise is `untested`; otherwise **No**, as far as the
rehearsal went.

### `report.json`

```json
{
  "version": 1,
  "sheets": [
    {
      "id": "C1",
      "summary": "Booking, allergies and deletion work; groups of 9+ need the phone number.",
      "promises": [
        {
          "id": "C1.group-booking",
          "state": "after_intervention",
          "intervention": {
            "type": "delivery_setup",
            "description": "Fill in the restaurant's phone number on the public page."
          },
          "evidence": [
            { "type": "screenshot", "path": "screenshots/C1/14-group-of-9.png" },
            { "type": "diff", "from": "S_1b", "to": "S_2", "change": "accounts" }
          ]
        },
        {
          "id": "C1.allergies",
          "state": "verified",
          "evidence": [{ "type": "snapshot", "tag": "S_2", "field": "accounts" }]
        },
        {
          "id": "C1.seat-from-mobile",
          "state": "failed",
          "blocked_by": "product",
          "evidence": [{ "type": "code", "ref": "web/src/sync/store.ts:372" }]
        },
        {
          "id": "C1.notifications",
          "state": "untested",
          "reason": "No messaging channel in the local environment."
        }
      ],
      "delivery_conditions": [],
      "fix": {
        "product": ["Let the waiter work from a signed-in session on mobile."],
        "offer": [],
        "delivery": ["Require the restaurant's phone number at sign-up."]
      }
    }
  ],
  "findings": [
    {
      "id": "F1",
      "title": "The waiter gets stuck on mobile",
      "sheet": "C1",
      "promise": "C1.seat-from-mobile",
      "area": "product",
      "severity": "blocker",
      "evidence": [
        { "type": "screenshot", "path": "screenshots/C1/08-mobile.png" },
        { "type": "code", "ref": "web/src/sync/store.ts:372-380" }
      ],
      "complaints": ["C1-day1#1", "C1-day2#1"]
    }
  ],
  "dismissed": [
    {
      "title": "Reminders sent 222 min early",
      "type": "environment_artifact",
      "reason": "The rehearsal ran outside service hours.",
      "complaints": ["C1-day2#2"]
    }
  ],
  "untested": [{ "sheet": "C1", "text": "Offline mode", "reason": "The network was never cut." }]
}
```

Reference:

- **Per sheet:** `id`, `summary`, `promises[]`; optional `delivery_conditions[]`,
  `fix: { product, offer, delivery }` (each list defaults to empty) and `written_verdict`
  (`ship` | `ship_with_help` | `do_not_ship` | `insufficient_evidence`).
- **Promises, by `state`:** `verified` (`evidence`, optional `no_reader` and `note`);
  `failed` (`blocked_by`: `product` | `offer` | `delivery`, `evidence`, optional `note`);
  `after_intervention` (`intervention`: `{ type: "delivery_setup", description }` or
  `{ type: "rescue", description, blocked_by: "product" | "offer" }`, `evidence`,
  optional `no_reader` and `note`); `untested` (`reason`).
- **Evidence, by `type`:** `screenshot` (`path`, optional `note`), `diff` (`from`, `to`,
  optional `change`), `snapshot` (`tag`, optional `field`: a dotted path such as `summary.tables`, or the path `diff` prints, `wines[id=7].soldout`, `wines[0].price`; a `[key=value]` selector must match exactly one item), `code` (`ref`: `path/file.ts:12` or `…:12-20`).
- **Findings:** `id`, `title`, `sheet`, `promise` (required for a `blocker`), `area`
  (`product` | `offer` | `delivery`), `severity` (`blocker` | `friction`),
  `after_intervention` (default `false`), `evidence`, optional `complaints[]` and, only with a
  `baseline`, `origin`: `{ type: "new" | "existing", reason, evidence[] }` (`screenshot` or
  `code`, of the live version and never the finding's own) or `{ type: "unknown" }`, the default.
  Example: `"origin": { "type": "existing", "reason": "The live version prints the old price
  too.", "evidence": [{ "type": "code", "ref": "src/print.ts:41" }] }`.
- **Dismissed:** `title`, `type` (`environment_artifact` | `false_positive` |
  `unconfirmed`), `reason`, optional `sheet` and `complaints[]`.
- **Untested:** `text`, `reason`, optional `sheet`.

Evidence paths: screenshots live under the rehearsal folder's `screenshots/`; code is
relative to `product.repo`, or prefixed with a `product.repos` name (neither can be the
rehearsal folder). Never `..`. The `change` of a `diff` piece of evidence must be a path (or
prefix) that really changes in that diff; otherwise `check` rejects it and tells you which
paths do change. The diffs you cite are recomputed from their two snapshots (the earlier one
before the later one), and the `diff-*.txt` written by `snapshot --diff` must exist because
the report links to it. Each finding is one sentence in business language, not a technical
dump.

## Variants

**Remote environment already running** (a customer demo, staging). You don't start or stop
it: record the URL and who maintains it in `rehearsal.yaml`, and under `teardown` list what
you create (accounts, test data, sessions), never other people's PIDs. Ask for permission
before writing to it. Isolate each sheet in its own browser profile (a separate Playwright
context): on a single remote origin you can't use `c1.lvh.me`. The state reader goes through
whatever read-only access you're given (a read-only user, a read-only admin endpoint); if
all you have is the public API, say so in `read_only_how` and remember it can't see inactive
items.

**One shared account, in sequence.** Without one account per sheet, sheets are no longer
independent: C1's final state is C2's starting point. Say so in each sheet's
`starting_point` ("after C1"). Run the customers **one after another**, never in parallel,
and take a snapshot between each so changes can be attributed: `S_0`, `S_1C1`, `S_1C2`,
`S_1C3` (tags can't contain `-`), and have each promise cite the diff for its own stretch
(`S_1C1 → S_1C2` for C2). Don't credit two sign-ups on the same account as independent, and
a promise that "another sheet already did" is `untested` with that reason.

**Feature mode** ("is this feature solid enough to merge?"). One or two sheets with
promises taken from the feature's **acceptance criteria** (happy path, mobile, a role without
permission, a reload or double submit), a single act (empty `day_2`) and `S_0 → S_1`. Arm A
reads **only the branch diff** and the code it touches. `bets.md` is optional. If the product
is already live, declare the `baseline`: whether the change makes anything worse is what decides
the merge. When you present the report, say it covers that feature, never "the product is ready".

**Full product** (several waves). Generate a map once with `paperfolk init --map`, review it
with the owner and keep `map.yaml` at the project root. Split the product into domain waves
(e.g. onboarding, floor, stock). Give each its own folder, 1–3 sheets and a `capability`
from the same map on each promise. Keep IDs stable. After each wave, run
`paperfolk coverage --map map.yaml --runs onboarding,floor,stock` with the completed folders
and propose the next wave from the critical gaps.

After fixes, keep the baseline intact. Re-run changed domains in **new folders**:

```bash
paperfolk compare --map map.yaml --before onboarding,floor,stock \
  --after onboarding,floor-next,stock --out compare.html
```

Evidence only from the same resolved folders is `carried_over`, not a fresh pass. Report
`still_passing` separately. **Fixed** excludes `newly_covered`. Keep unchanged waves in both
sets: losing all proof of a verified critical capability is a regression. Exit 1 means a
regression; 2 means invalid input. Without `--map`, compare two individual folders.
Run `report` in each wave first so the comparison links to current customer verdicts.

**Fast, READ ONLY `snapshot.sh` readers.** Select just the test accounts and fields needed,
including hidden records. Use stable IDs, deterministic ordering, read-only credentials and
short timeouts. Emit one JSON document, no secrets. Examples:

- Postgres: use `snapshot.example.sh` with a SELECT-only role, `BEGIN TRANSACTION READ ONLY`
  and indexed filters. Aggregate by business entity, not one query per record.
- SQLite: `sqlite3 -readonly -json "$DB_PATH" 'SELECT id, status FROM orders ORDER BY id'`
  piped to `jq -s '{orders: (.[0] // [])}'` handles an empty result.
- HTTP: in Bash with `set -euo pipefail`, GET only:
  `curl -fsS --max-time 10 "$STATE_URL" | jq -e '{orders: [.orders[] | {id, status}]}'`.
  A public endpoint may not show hidden rows. Never put tokens in URLs.

Before the rehearsal, confirm a known UI change appears in the diff. For `mutates_state`,
cite the changed path or a snapshot field that differs from the first read. Fix the reader
before sealing; do not change it between cited snapshots. `no_reader` is a visible exception
for genuinely inaccessible state, not a way to turn a failed write into a pass.

**Sharing.** `paperfolk report --embed` inlines local screenshots (PNG, JPEG, GIF, WebP,
static SVG; 8 MiB each, 32 MiB total) instead of linking them. Diff and snapshot citations
stay as text. `check` blocks likely credentials in `report.json`, `rehearsal.yaml`, sheet
YAML files and all files under `diaries/` and `snapshots/` (including text diffs). Redact
the indicated file and line. Review screenshots manually: the guard does not inspect them
or catch every secret.

## Per-harness adaptation

**Claude Code.** Install the skill at `.claude/skills/paperfolk-rehearse/SKILL.md` in the
repo (or `~/.claude/skills/`). Launch Arm A and each blind customer with the _Task_ tool
(subagents), each with its own browser (the Playwright MCP server) and **without** repo
reading tools or a terminal: the tool list enforces blindness, not the instructions.

**Antigravity / moa.** Put this file in the project's skills folder or link it from
`AGENTS.md`. Blind customers are async subagents with a browser and an empty working
directory outside the repo (e.g. `/tmp/work-C1`), holding only their task. A fast
model is enough for a customer; use the most capable one for the stage manager and the
triage.

**Codex.** Add to the repo's `AGENTS.md`: "For a pre-launch rehearsal, follow
`paperfolk-rehearsal/SKILL.md`." Each blind customer is a separate session started in an
empty directory outside the repo, with a browser (Playwright) and no access to the checkout.
The only exchange with the stage manager is through files: the diary and the screenshots.

In any harness: if you can't truly isolate a customer, say so in the report (`untested` or
`dismissed`) instead of claiming the run was blind.
