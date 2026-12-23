<picture><source media="(prefers-color-scheme: dark)" srcset="assets/logo-horizontal-dark.svg"><img alt="Paperfolk" src="assets/logo-horizontal-light.svg" width="320"></picture>

**A pre-launch dress rehearsal for your product, run by the agents you already use.**

Paperfolk answers one question: **"what happens if we hand the product to these customers
tomorrow?"** The result is a **one-page launch report** with a verdict per
customer — _ship_, _ship with help_, _do not ship_ or _insufficient evidence_ — that sorts
what needs fixing into **product**, **offer** and **delivery**, and always says what was
**not tested**.

Paperfolk comes in two parts:

- **`SKILL.md`** — the protocol your agent follows (Claude Code, Antigravity/moa, Codex…). It
  reads the code against what was sold, sends blind customers through the product in a
  browser over two acts, and triages what they report with healthy skepticism.
- **The `paperfolk` CLI** — seven deterministic commands to run a rehearsal, aggregate
  coverage across several rehearsals, and compare runs. **It never calls a model or opens
  a browser**, and it computes the verdict instead of letting anyone write it.

## Quick start

Requires Node.js ≥ 22.18. Run [`paperfolk` from npm](https://www.npmjs.com/package/paperfolk)
with `npx`. No global install is needed.

```bash
npx paperfolk init
npx paperfolk seal --dry-run --dir=paperfolk-rehearsal
cd paperfolk-rehearsal
```

`init` creates `paperfolk-rehearsal/` with `SKILL.md` and the templates. The dry run
validates `rehearsal.yaml` and `sheets/*.yaml` without sealing.

Then ask your agent: **"Read `SKILL.md` and run the pre-launch rehearsal for this product."**
The skill asks for your customer sheets, seals them, brings up a local environment and
hands you `report.html`. Add `paperfolk-rehearsal/` to your `.gitignore`: the rehearsal
record is private.

## Install

**Optional global install** (then you can omit `npx`):

```bash
npm install --global paperfolk
```

**From source, for contributors** (from the cloned repo, with pnpm):

```bash
pnpm install --frozen-lockfile
pnpm build
node dist/cli.js --version
```

`--version` (or `-v`) prints the commit `dist/` was built from, and whether `src/` had
uncommitted changes. If it doesn't match your clone, run `pnpm build` again.

## Commands

Without a global install, prefix the commands in this table with `npx`.

| Command | What it does |
| --- | --- |
| `paperfolk init [--out <dir>] [--force] [--map]` | Creates the rehearsal folder (default `paperfolk-rehearsal/`) with `rehearsal.yaml`, `sheets/sheet-1.yaml`, `snapshot.example.sh`, `bets.md` and `SKILL.md` (plus `map.yaml` with `--map`). Refuses to write into a non-empty folder unless you pass `--force`, and even then only rewrites its own templates (never following symlinks). |
| `paperfolk seal [--dir <dir>] [--force] [--dry-run]` | Validates `rehearsal.yaml` and every `sheets/*.yaml`, then records in `seal.json` the SHA-256 of those files and of `bets.md` and `arm-a.md` (both optional). If anything changed since the last seal, it fails and lists the changes; `--force` reseals and keeps the previous seal in `history`. `--dry-run` runs every check without writing anything. Warns if `bets.md` still has `<…>` template placeholders, and if a `product.repo(s)` checkout isn't a git repo, is dirty, or isn't at `revision`. |
| `paperfolk snapshot <tag> [--dir <dir>] [--diff <previous-tag>] [--after-intervention]` | Runs the read-only state reader from `rehearsal.yaml` (`snapshot.command`, no shell, tag as the last argument, with a timeout) and saves `snapshots/<tag>.json`. Requires a seal. With `--diff`, it also writes `snapshots/diff-<previous>-<tag>.json` and `.txt`: additions, removals and changes, matching collection items by `id` and ignoring `ignore_fields` (if `<tag>` already exists, it only recomputes the diff). `--after-intervention` stamps the snapshot with the `AFTER_INTERVENTION` marker. Tags can't contain `-`. |
| `paperfolk check [--dir <dir>] [--json]` | The judge. Blocks [likely secret leaks](#sharing-and-secrets), validates `report.json` and checks that nothing sealed has changed; that every promise on every sheet has a state and evidence; that every piece of evidence exists (an image under `screenshots/`, a snapshot, a diff recomputed from its snapshots — with its `change` present in it — or a `file:line` in `product.repo`/`repos`); that a verified `mutates_state` promise cites a diff whose `change` really changed, or a snapshot whose `field` differs from the first one; that all cited snapshots were taken by the same reader (`reader_sha256`); that blocker findings match their promise's state; that no snapshot predates the seal; that every intervention is marked; and that every complaint listed in a diary is cited in `findings` or `dismissed` (not that the triage was right, nor that the customer listed everything). Rehearsals first sealed before 0.1.3 skip that last rule, with a notice. With a `state_root` in a sheet, its diffs and snapshots must cite paths inside it. A complaint dismissed only in another customer's sheet gets a notice. Then it **computes the verdict** per customer. If `report.json` carries a `written_verdict` that disagrees, it rejects it and explains why. With a `baseline`, it also answers [whether the change makes anything worse](#does-this-change-make-anything-worse) (`worse` in `--json`). |
| `paperfolk report [--dir <dir>] [--out <file>] [--embed]` | Runs `check` again and, only if it passes, renders `report.html`: a self-contained page (no network, no JavaScript) that reads well on desktop and mobile. `--embed` (off by default) inlines the cited screenshots so the file can be shared alone; see [Sharing and secrets](#sharing-and-secrets). At the top, "Fix first" lists up to five items, most severe first; friction and dismissed findings are collapsed under `<details>`. A finding also appears beside the `verified` promise it names. With a `baseline`, the page opens with two answers, whether the change makes anything worse and whether it delivers what was promised, and every finding shows its origin. |
| `paperfolk coverage --map <map.yaml> --runs <dir1,dir2,…> [--out <file>] [--json]` | Runs `check` on each rehearsal (rejecting any that fails or cites a `capability` missing from the map) and aggregates their promises per capability: `verified`, `after_intervention`, `partial`, `failed`, `untested` or `not_testable`. Prints % covered, % verified, % failed and the gaps, and writes `coverage.html` (next to `map.yaml` unless you pass `--out`). A failure counts as covered, never as passed. |
| `paperfolk compare --before <dir> --after <dir> [--out <file>] [--json]` | Re-runs `check` on both rehearsals (never trusting a stale `report.html`) and classifies each sheet verdict (improved, regressed, same, added, removed) and each promise (`fixed`, `regressed`, `still_failing`, `still_passing`, `added`, `removed`, `other`). With `--map <map.yaml>`, `--before`/`--after` take comma-separated rehearsal folders and it compares `coverage` instead, per capability (`fixed`, `regressed`, `newly_covered`, `carried_over`, `still_failing`, `still_passing`, `unchanged`, `untested`). `--out` writes `compare.html`. Compare two different folders with the same `product.name`, or two different sets of folders against the same map. Integrity notices of both runs are printed to stderr and shown in `compare.html`. **A regression** is: a sheet verdict that got worse (`ship` > `ship_with_help` > `insufficient_evidence` > `do_not_ship`); a promise that got worse (`verified` > `after_intervention` > `failed`/rescued); a capability that got worse (`verified` > `partial` > `after_intervention` > `failed`); or, in map mode, a **critical** capability that was `verified` and is now untested or not testable (the proof is gone). Exit `0` no regressions · `1` at least one · `2` invalid input. `--json` keys are snake_case, as in `coverage --json`. |

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Every customer can be shipped to (with or without help). `report` also exits `0` once it has written the report. |
| `1` | At least one customer is `do_not_ship`. |
| `3` | No customer is `do_not_ship`, but at least one is `insufficient_evidence`. |
| `2` | Configuration, validation or integrity error: nothing was decided. |

### How the verdict is computed

Per sheet, over its **critical** promises, in this order:

1. Any promise `failed` because of `product` or `offer`, or one that only worked after a
   `rescue` → **`do_not_ship`**.
2. Any `untested`, or `failed` because of `delivery` with no tested remedy →
   **`insufficient_evidence`**.
3. Any resolved by a tested `delivery_setup`, or any `delivery_conditions` →
   **`ship_with_help`**.
4. All `verified` → **`ship`** (for what was tested; the report always shows its
   "Not tested" section).

Non-critical promises never block or make the evidence insufficient, even with a blocker
finding (if that would really prevent shipping, the promise should have been critical on
the sheet). A `delivery_setup` on any promise, critical or not, still adds its condition.
Environment artifacts and false positives go under `dismissed` and never change the verdict.
The full `report.json` format is documented in `SKILL.md`.

### Does this change make anything worse?

When you rehearse a change to a product that is already live, most problems may be there
already. Declare what is live as `baseline` in `rehearsal.yaml`, and give each finding an
`origin` with evidence from the live version. `check` computes the answer; verdicts and exit
codes stay the same.

| If… | Answer |
| --- | --- |
| any finding is `new` | **Yes**, with how many and how many block a promise (if none does, their titles) |
| otherwise: a finding's origin was not checked, a failed or rescued promise has no blocker finding of the same kind, or a critical promise is `untested` | **We don't know**, with what is missing |
| otherwise | **No**, as far as the rehearsal went, with how many non-critical promises were not tested |

## Schemas

Unknown keys are an error (almost always a typo). Check your files with
`npx paperfolk seal --dry-run`.

### `rehearsal.yaml`

| Key | Required | Description |
| --- | --- | --- |
| `version` | yes | `1` |
| `product.name`, `product.revision` | yes | What the customer calls the product, and the exact commit under test (`main@3f2a9c1`; with several repos, `backend@ab12cd3 web@ef45678`). |
| `product.url` | no | The disposable environment (local or a remote demo), never production. |
| `product.repo` | no | Local checkout where `check` verifies every `file:line`. Ideally a clean tree at `revision` (`git worktree add`); with an export (`git archive`), the report warns that the commit can't be verified. |
| `product.repos` | no | Instead of `repo`, for products spanning several repositories: `{ backend: ../api, web: ../web }`. Code is cited with the repo name first: `backend/src/x.php:12`. |
| `baseline.revision` | with `baseline` | The commit that is live today, when rehearsing a change to it. |
| `baseline.repo`, `baseline.repos` | no | Its checkout, declared like the product's, where `check` verifies the `file:line` of an `origin`. Code from a checkout at another commit, or with uncommitted or untracked files, does not count. With several, name each commit as `backend@ab12cd3 web@ef45678` so each one is compared with its own. |
| `timezone`, `owner` | yes / no | `owner` is whoever decides the launch with the report in hand. |
| `snapshot.command` | yes | Reader program and its arguments (no shell); it receives the tag as its last argument. |
| `snapshot.read_only`, `snapshot.read_only_how` | yes | `true`, and how read-only access is guaranteed. |
| `snapshot.format`, `snapshot.timeout_seconds` | no | `json` (default) or `text`; 60 s by default. |
| `snapshot.ignore_fields` | no | Volatile fields the diff ignores (`[captured_at]`). |
| `snapshot.label_field` | no | Field the diff shows next to the id: `wines[id=7] (Napa Cabernet).soldout`. |
| `teardown` | no | What the agent removes when it's done. |

### `sheets/*.yaml`

| Key | Required | Description |
| --- | --- | --- |
| `version`, `id`, `customer`, `profile`, `starting_point` | yes | |
| `state_root` | no | Where this customer's data lives in the snapshots (`accounts[id=harbor-tavern]`). `check` then rejects a diff or snapshot, cited by this sheet or its findings, whose path is not inside it. It compares the customer with itself even if the list is reordered. Needs JSON snapshots. |
| `roles[]` | yes (≥1) | `role`, `device` and an optional `viewport` (`390x844`). `device` is a closed list: **`desktop` \| `tablet` \| `mobile`** (a laptop is `desktop`). One person with two devices is two roles. |
| `promises[]` | yes (≥1) | `id`, `text`, `critical`; optionally `depends_on`, `mutates_state: true` and `capability` (an id from `map.yaml`). A `mutates_state` promise writes data: to verify it, `check` requires a diff with a `change`, a snapshot whose `field` differs from the first one, or a `no_reader` explaining why neither is possible. |
| `day_1` | yes (≥1) | Day 1 tasks, in business language. |
| `day_2` | no | Day 2 tasks; empty in feature mode (a single act). |

`bets.md` and `arm-a.md` are optional; when present, they are sealed too.

### `map.yaml`

```yaml
version: 1
product: Comanda
revision: main@3f2a9c1            # optional: warns if a rehearsal ran another revision
capabilities:
  - id: onboarding.empty-account
    domain: Onboarding and menu
    title: A new restaurant signs up and publishes its menu without help.
    critical: true
    testable: true
  - id: notifications.whatsapp
    domain: Notifications
    title: Guests get a WhatsApp reminder the day before.
    critical: false
    testable: false
    untestable_reason: No messaging channel in the local environment.
```

`untestable_reason` is required with `testable: false`, and only allowed then. Untestable
capabilities are left out of the percentages.

### `report.json`

Written by the agent at the end of the rehearsal and judged by `check`: one entry per sheet
(`summary`, `promises` with their `state` and `evidence`, `delivery_conditions`, `fix`, an
optional `written_verdict`), plus `findings`, `dismissed` and `untested`. `SKILL.md` has the
full reference and an example.

## Three scales, one core

- **A single feature** (1–2 sheets, one act): promises come from the acceptance
  criteria, and Arm A reads only the branch diff.
- **A pre-launch rehearsal** (3–5 customers, two acts): the default.
- **Full-product coverage**: `map.yaml` (template via `npx paperfolk init --map`) lists the
  product's capabilities; each rehearsal is a regular folder whose promises cite their
  `capability`, and `paperfolk coverage` aggregates them into `coverage.html`:

```bash
npx paperfolk coverage --map map.yaml --runs rehearsals/onboarding,rehearsals/floor,rehearsals/stock
```

- **Evolution between runs**: `npx paperfolk compare --before rehearsals/2026-12-01 --after rehearsals/2026-12-15 --out compare.html`
  (or with `--map` for coverage runs) shows what was fixed and what regressed.

## Full-product rehearsal, wave by wave

1. **Map once.** Run `npx paperfolk init --map --out rehearsals/onboarding`. Review the generated
   map with the owner and move `rehearsals/onboarding/map.yaml` to `map.yaml` in the project
   root. Keep capability and promise IDs stable so evidence stays comparable.
2. **Split by domain.** Give each wave its own folder (`npx paperfolk init --out rehearsals/floor`),
   1–3 customer sheets, and a `capability` from the shared map on each promise. Seal, take
   snapshots, run `check`, then `report`. Use `coverage` to pick the next critical gap.
3. **Re-test after fixes.** Keep baseline folders intact. Record fresh waves in new folders:

```bash
npx paperfolk compare --map map.yaml --out compare.html \
  --before rehearsals/onboarding,rehearsals/floor,rehearsals/stock \
  --after  rehearsals/onboarding-2,rehearsals/floor-2,rehearsals/stock
```

A capability backed only by folders shared between both sets is `carried_over`, not
re-tested. Identity is by **resolved folder path**, not by file contents or revision.
A fresh pass can be `still_passing`. **Fixed** counts improvements to previously tested
capabilities, never `newly_covered`. Omitting the only proof of a previously verified
critical capability counts as a regression. Both comparison and coverage pages link to
local `report.html` files when they are at least as recent as their `report.json`.

### Writing a fast read-only state reader

Adapt `snapshot.example.sh` as `snapshot.sh`. The CLI runs it from the rehearsal folder
with the tag as the last argument. Print one JSON document to stdout and diagnostics to
stderr. Use read-only credentials, filter to the test accounts and fields under test,
include hidden rows, and give collection items unique, stable `id` values. Keep volatile
fields out of the result or list them in `ignore_fields`.

- **Postgres:** follow the template: a SELECT-only role, `BEGIN TRANSACTION READ ONLY`,
  indexed filters and ordered JSON aggregates. Bound query time below the CLI timeout.
- **SQLite:** `sqlite3 -readonly -json "$DB_PATH" 'SELECT id, status FROM orders ORDER BY id'`.
  Wrap the rows under a stable key with `jq -s '{orders: (.[0] // [])}'` if needed.
- **HTTP:** use a dedicated read-only GET endpoint. In Bash with `set -euo pipefail`:
  `curl -fsS --max-time 10 "$STATE_URL" | jq -e '{orders: [.orders[] | {id, status}]}'`.
  Keep credentials out of URLs, logs and evidence.

Test the reader against a known UI change before sealing. For `mutates_state`, cite the
actual diff `change` or a snapshot `field` that differs from the first read. Use `no_reader`
only to explain a genuine blind spot, not to excuse a missing write. It appears in the notes.

### Sharing and secrets

`npx paperfolk report --embed` inlines screenshot previews: PNG, JPEG, GIF, WebP or static SVG,
up to 8 MiB each and 32 MiB across all previews. Only regular files under `screenshots/`
are allowed, never symlinks. Snapshot and diff citations become text, not attachments.
Without `--embed`, evidence stays linked to the rehearsal folder.

`check` (and therefore `report`) blocks likely credentials in `report.json`, `rehearsal.yaml`,
sheet YAML files, and every file under `diaries/` and `snapshots/`, including text diffs.
Redact the indicated file and line before sharing. The scan is not exhaustive and does not
inspect screenshots: review them yourself.

## The rehearsal folder

```text
paperfolk-rehearsal/
  rehearsal.yaml         product, commit, local repo, state reader, teardown
  sheets/*.yaml          one customer per sheet: promises sold, roles, Day 1 and Day 2
  bets.md                what the owner expects to happen (optional, sealed)
  arm-a.md               the agent's code pass (optional, sealed)
  seal.json              SHA-256 fingerprints and their history
  snapshot.sh            your state reader (a copy of snapshot.example.sh)
  snapshots/             S_0, S_1, S_1b, S_2… and their diffs
  diaries/               the blind customers' diaries, each ending in "## Complaints"
  screenshots/           their screenshots (the only ones check accepts as evidence)
  report.json            the stage manager's closing record
  report.html            the one-page launch report
```

For full-product coverage, `map.yaml` can live wherever you like; `coverage.html` is written
next to it.

The seal and the snapshots catch accidental changes; they are not a signature and won't stop
anyone from forging the files on purpose. `snapshot.sh` isn't sealed, but each snapshot
records the fingerprint (`reader_sha256`) of every `snapshot.command` argument that is a file
inside the rehearsal folder, and `check` rejects a report that cites snapshots taken by
different readers. A reader outside the folder, or a module it imports, isn't fingerprinted.

## Environments

- **Local** (default): the agent brings up a disposable environment with all its processes
  (API, web, workers, queues, cron), gives each account its own origin (`c1.lvh.me`,
  `c2.lvh.me`…) so sessions don't collide, and tears everything down at the end.
- **Remote** (a customer demo or staging that's already running): the agent neither starts
  nor stops it, asks before writing to it, isolates each sheet in its own browser profile,
  and only removes what it created (accounts, test data, sessions).
- **Multi-repo products**: use `product.repos` instead of `product.repo` and cite code as
  `backend/…`, `web/…`.
- **One shared account**: sheets stop being independent, so blind customers run one after
  another, with a snapshot between each (`S_0`, `S_1C1`, `S_1C2`…).

`SKILL.md` covers each of these in detail.

## What Paperfolk doesn't do

It doesn't drive browsers, interpret your database, pick models, run SQL or bring up your
environment, and it doesn't predict how real people will behave. It shows what happened with
these customers in this environment, with evidence.

## Using it from your agent

If you install the skill outside the rehearsal folder, refresh that copy of `SKILL.md` every
time you upgrade Paperfolk.

- **Claude Code**: install the skill at `.claude/skills/paperfolk-rehearse/SKILL.md` in your
  repo (or in `~/.claude/skills/`). Arm A and each blind customer run as subagents, each with
  its own Playwright browser and no repo or terminal tools.
- **Antigravity / moa**: put `SKILL.md` in the project's skills folder or link it from
  `AGENTS.md`. Blind customers are async subagents with a browser and an empty working
  directory outside the repo.
- **Codex**: add to the repo's `AGENTS.md`: _"For a pre-launch rehearsal, follow
  `paperfolk-rehearsal/SKILL.md`."_ Each blind customer is a separate session started in an
  empty directory outside the repo.

## Development

```bash
pnpm install
pnpm check            # biome + tsc --noEmit + vitest (including E2E against dist/cli.js)
pnpm test:coverage    # 100 % required in src/core/
```

`src/core/` is pure (Zod schemas, the judge, the diff, report rendering) and fully covered;
`src/commands/` does the I/O and is tested end to end against the compiled binary, using two
synthetic rehearsal records modeled on real rehearsals (`test/fixtures/`).

## Links and license

Website: <https://paperfolk.dev> · Source: <https://github.com/e-aleixandre/paperfolk>

Paperfolk is released under the [MIT License](LICENSE).
