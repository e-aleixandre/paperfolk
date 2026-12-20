import { realpathSync } from "node:fs";
import { relative, resolve } from "node:path";
import {
  type CoverageSide,
  compareCoverage,
  compareRehearsals,
  productMismatch,
} from "../core/compare.js";
import { renderCompare } from "../core/compare-html.js";
import { computeCoverage, type RehearsalRun } from "../core/coverage.js";
import { formatProblem } from "../core/issues.js";
import type { ProductMap } from "../core/schemas.js";
import { codeOf, UsageError, writeAtomic } from "../fsx.js";
import { EXIT, type Io, VERSION } from "../io.js";
import { loadMap, loadRun, runName, uniqueRuns } from "./coverage.js";

// paperfolk compare: re-judges both runs with the rules of check (or
// coverage, with --map), never trusting a report.html on disk, and says what
// got better and what got worse. Exit 1 only when something got worse.

export type CompareArgs = {
  readonly before: string;
  readonly after: string;
  readonly map: string | undefined;
  readonly out: string | undefined;
  readonly json: boolean;
};

const split = (list: string): string[] =>
  list
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");

function rehearsalSide(path: string, out: string, io: Io) {
  const dir = resolve(io.cwd, path);
  return loadRun(dir, runName(dir, out), out);
}

async function coverageSide(
  list: string,
  map: ProductMap,
  out: string,
  io: Io,
  cache: Map<string, RehearsalRun>,
): Promise<CoverageSide> {
  const rehearsals: RehearsalRun[] = [];
  const labels = new Set(Array.from(cache.values(), (r) => r.name));
  for (const run of uniqueRuns({ runs: split(list) }, io, out, labels)) {
    // Resolve aliases once and judge a shared folder only once, on both sides.
    const loaded = cache.get(run.real) ?? (await loadRun(run.dir, run.shown, out));
    cache.set(run.real, loaded);
    rehearsals.push(loaded);
  }
  const result = computeCoverage(map, rehearsals);
  if (!result.ok) {
    throw new UsageError([
      `invalid coverage for ${list}: ${result.problems.length} problem(s)`,
      ...result.problems.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  const revision = [...new Set(rehearsals.map((r) => r.revision))].join(" · ");
  return { name: rehearsals.map((r) => r.name).join(", "), revision, coverage: result };
}

function sameRuns(before: ReadonlyArray<string>, after: ReadonlyArray<string>, io: Io): void {
  const real = (path: string) => {
    try {
      return realpathSync(resolve(io.cwd, path));
    } catch {
      throw new UsageError([`${path}: does not exist`]);
    }
  };
  const key = (list: ReadonlyArray<string>) => [...new Set(list.map(real))].sort().join("\n");
  if (key(before) === key(after)) {
    throw new UsageError([
      `--before and --after are the same folder (${before.join(", ")}): nothing to compare`,
    ]);
  }
}

async function write(out: string, page: string): Promise<void> {
  try {
    await writeAtomic(out, page);
  } catch (error) {
    throw new UsageError([`cannot write ${out} (${codeOf(error)})`]);
  }
}

export async function compareCommand(args: CompareArgs, io: Io): Promise<number> {
  const out = args.out === undefined ? undefined : resolve(io.cwd, args.out);
  if (out !== undefined && !out.endsWith(".html")) {
    throw new UsageError(["--out must be an .html file"]);
  }
  const target = out ?? resolve(io.cwd, "compare.html");
  const mapped = args.map !== undefined;
  const [before, after] = [args.before, args.after].map((list) => (mapped ? split(list) : [list]));
  sameRuns(before ?? [], after ?? [], io);
  const comparison =
    args.map === undefined
      ? await compareFolders(args, target, io)
      : await compareMapped(args, args.map, target, io);
  for (const notice of comparison.notices) io.err(`notice: ${notice}`);
  if (out !== undefined) await write(out, renderCompare({ comparison, version: VERSION }));
  if (args.json) {
    io.out(JSON.stringify({ ok: true, ...comparison }, null, 2));
  } else {
    const file = out === undefined ? null : relative(io.cwd, out) || out;
    for (const line of summaryLines(comparison, file)) io.out(line);
  }
  return comparison.regressions > 0 ? EXIT.doNotShip : EXIT.ok;
}

async function compareFolders(args: CompareArgs, out: string, io: Io) {
  const before = await rehearsalSide(args.before, out, io);
  const after = await rehearsalSide(args.after, out, io);
  const mismatch = productMismatch(before, after);
  if (mismatch !== null) throw new UsageError([mismatch]);
  return compareRehearsals(before, after);
}

async function compareMapped(args: CompareArgs, mapPath: string, out: string, io: Io) {
  const path = resolve(io.cwd, mapPath);
  const map = await loadMap(path, relative(io.cwd, path) || path);
  const cache = new Map<string, RehearsalRun>();
  const before = await coverageSide(args.before, map, out, io, cache);
  const after = await coverageSide(args.after, map, out, io, cache);
  return compareCoverage(before, after);
}

function summaryLines(
  c: ReturnType<typeof compareRehearsals> | ReturnType<typeof compareCoverage>,
  file: string | null,
): string[] {
  const counts: Record<string, number> =
    c.kind === "rehearsal" ? c.promise_counts : c.capability_counts;
  const lines = [`${c.before.name} (${c.before.revision}) → ${c.after.name} (${c.after.revision})`];
  if (c.kind === "rehearsal") {
    for (const s of c.sheets.filter((x) => x.trend !== "same")) {
      lines.push(`  sheet ${s.id}: ${s.before ?? "absent"} → ${s.after ?? "absent"} (${s.trend})`);
    }
  }
  for (const [trend, n] of Object.entries(counts)) {
    if (n > 0 || trend === "carried_over") lines.push(`  ${trend.replace(/_/g, " ")}: ${n}`);
  }
  if (c.kind === "coverage") {
    for (const x of c.capabilities.filter((y) => y.trend === "regressed")) {
      lines.push(`  regressed · ${x.capability.id} · ${x.before} → ${x.after}`);
    }
  }
  lines.push(c.regressions > 0 ? `${c.regressions} regression(s).` : "No regressions.");
  if (file !== null) lines.push(file);
  return lines;
}
