import { realpathSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  type Coverage,
  computeCoverage,
  gaps,
  percent,
  type RehearsalRun,
} from "../core/coverage.js";
import { renderCoverage, STATE_LABEL } from "../core/coverage-html.js";
import { runLabel } from "../core/html.js";
import { formatProblem, parseWith } from "../core/issues.js";
import { type ProductMap, ProductMapSchema } from "../core/schemas.js";
import { codeOf, isRegularInside, UsageError, writeAtomic } from "../fsx.js";
import { EXIT, type Io, VERSION } from "../io.js";
import { runCheck } from "./check.js";

// paperfolk coverage: re-judges every rehearsal folder given in --runs with
// the same rules as check, refuses any that does not pass, and adds their
// promises up against map.yaml. It writes coverage.html and nothing else.

export type CoverageArgs = {
  readonly map: string;
  readonly runs: ReadonlyArray<string>;
  readonly out: string | undefined;
  readonly json: boolean;
};

export async function loadMap(path: string, shown: string): Promise<ProductMap> {
  let value: unknown;
  try {
    value = parseYaml(await readFile(path, "utf8"));
  } catch (error) {
    if (codeOf(error) === "ENOENT") throw new UsageError([`${shown}: does not exist`]);
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    throw new UsageError([`${shown}: cannot read (${reason})`]);
  }
  const parsed = parseWith(ProductMapSchema, value, shown);
  if (!parsed.ok) throw new UsageError(parsed.problems.map(formatProblem));
  return parsed.value;
}

// Link report.html only when it was generated after the report.json it shows.
function currentReport(dir: string): boolean {
  if (!isRegularInside(dir, "report.html")) return false;
  return statSync(join(dir, "report.html")).mtimeMs >= statSync(join(dir, "report.json")).mtimeMs;
}

export async function loadRun(
  dir: string,
  shown: string,
  out: string,
): Promise<RehearsalRun & { product: string }> {
  let checked: Awaited<ReturnType<typeof runCheck>>;
  try {
    // A folder alias must not change the base for relative product checkouts.
    checked = await runCheck(realpathSync(dir));
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    throw new UsageError([
      `${shown}: the rehearsal does not pass paperfolk check`,
      ...error.lines.map((l) => `  ${l}`),
    ]);
  }
  const { loaded, result } = checked;
  if (!result.ok) {
    throw new UsageError([
      `${shown}: invalid report (${result.problems.length} problem(s)); inspect it with npx paperfolk check from that rehearsal folder`,
      ...result.problems.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  const link = relative(dirname(out), join(dir, "report.html")).split(sep).join("/");
  const report = currentReport(dir) && runLabel(link) === link ? link : null;
  const { revision } = loaded.rehearsal.product;
  return {
    name: shown,
    product: loaded.rehearsal.product.name,
    revision,
    sheets: result.sheets,
    report,
    notices: result.notices,
  };
}

function printSummary(c: Extract<Coverage, { ok: true }>, out: string, io: Io): void {
  const { summary } = c;
  const p = (n: number) => `${percent(n, summary)} %`;
  io.out(
    `${c.map.product} · ${c.rehearsals.length} rehearsal(s) · ${summary.total} capabilities (${summary.applicable} testable)`,
  );
  io.out(`  covered:  ${p(summary.covered)} (${summary.covered})`);
  io.out(`  verified: ${p(summary.byState.verified)} (${summary.byState.verified})`);
  const failed = percent(summary.byState.failed, summary, true);
  io.out(`  failed:   ${failed} % (${summary.byState.failed})`);
  io.out(
    `  partial or after intervention: ${summary.byState.partial + summary.byState.after_intervention} · not testable: ${summary.byState.not_testable}`,
  );
  const open = gaps(c.capabilities);
  io.out(open.length === 0 ? "No open gaps." : `Open gaps (${open.length}):`);
  for (const gap of open) {
    io.out(
      `  ${STATE_LABEL[gap.state].toLowerCase()} · ${gap.capability.id}${gap.capability.critical ? " · critical" : ""} · ${gap.capability.title}`,
    );
  }
  for (const notice of c.notices) io.err(`notice: ${notice}`);
  io.out(relative(io.cwd, out) || out);
}

function asJson(c: Extract<Coverage, { ok: true }>) {
  return {
    ok: true,
    product: c.map.product,
    summary: {
      total: c.summary.total,
      applicable: c.summary.applicable,
      covered: c.summary.covered,
      by_state: c.summary.byState,
      pct_covered: percent(c.summary.covered, c.summary),
      pct_verified: percent(c.summary.byState.verified, c.summary),
      pct_failed: percent(c.summary.byState.failed, c.summary, true),
    },
    capabilities: c.capabilities.map((x) => ({
      id: x.capability.id,
      state: x.state,
      conflict: x.conflict,
      attempts: x.attempts,
    })),
    gaps: gaps(c.capabilities).map((x) => x.capability.id),
    notices: c.notices,
  };
}

export function runName(dir: string, out: string): string {
  return runLabel(relative(dirname(out), dir).split(sep).join("/") || ".");
}

export function uniqueRuns(
  args: Pick<CoverageArgs, "runs">,
  io: Io,
  out: string,
  labels = new Set<string>(),
): Array<{ dir: string; shown: string; real: string }> {
  if (args.runs.length === 0) throw new UsageError(["--runs needs at least one rehearsal folder"]);
  const seen = new Map<string, string>();
  return args.runs.map((run) => {
    const dir = resolve(io.cwd, run);
    // Different private paths may have the same last segment. Keep their
    // labels distinct: coverage uses them to associate attempts with runs.
    const label = runName(dir, out);
    let shown = label;
    for (let i = 2; labels.has(shown); i++) shown = `${label} (${i})`;
    labels.add(shown);
    let real: string;
    try {
      real = realpathSync(dir);
    } catch {
      throw new UsageError([`${shown}: does not exist`]);
    }
    const twin = seen.get(real);
    if (twin !== undefined)
      throw new UsageError([
        `${shown} is the same rehearsal as ${twin}: it would be counted twice`,
      ]);
    seen.set(real, shown);
    return { dir, shown, real };
  });
}

export async function coverageCommand(args: CoverageArgs, io: Io): Promise<number> {
  const mapPath = resolve(io.cwd, args.map);
  const out = resolve(io.cwd, args.out ?? join(dirname(mapPath), "coverage.html"));
  if (!out.endsWith(".html")) throw new UsageError(["--out must be an .html file"]);
  const map = await loadMap(mapPath, relative(io.cwd, mapPath) || mapPath);
  const rehearsals: RehearsalRun[] = [];
  for (const run of uniqueRuns(args, io, out))
    rehearsals.push(await loadRun(run.dir, run.shown, out));
  const result = computeCoverage(map, rehearsals);
  if (!result.ok) {
    throw new UsageError([
      `invalid coverage: ${result.problems.length} problem(s)`,
      ...result.problems.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  const page = renderCoverage({ coverage: result, version: VERSION });
  try {
    await writeAtomic(out, page);
  } catch (error) {
    throw new UsageError([`cannot write ${out} (${codeOf(error)})`]);
  }
  if (args.json) {
    io.out(JSON.stringify(asJson(result), null, 2));
  } else {
    printSummary(result, out, io);
  }
  return EXIT.ok;
}
