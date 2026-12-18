import { readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import type { CheckResult, EvidenceProbe, SnapshotInfo } from "../core/check.js";
import { checkReport } from "../core/check.js";
import { betsNotice } from "../core/integrity.js";
import { formatProblem, parseWith } from "../core/issues.js";
import { type Rehearsal, SnapshotFileSchema } from "../core/schemas.js";
import {
  assertPlainDir,
  isImageInside,
  isRegularInside,
  readInside,
  readTextInsideSync,
  UsageError,
  within,
} from "../fsx.js";
import { checkoutNotices, reposOf } from "../git.js";
import { EXIT, type Io } from "../io.js";
import { currentManifest, type LoadedRehearsal, loadJson, loadRehearsal } from "../load.js";

// paperfolk check: loads the rehearsal, gives the pure judge (core/check.ts)
// a read-only view of the disk, and prints its decision. Shared with report,
// which refuses to render a report that does not pass.

async function loadSnapshots(dir: string): Promise<SnapshotInfo[]> {
  if (!(await assertPlainDir(join(dir, "snapshots"), "snapshots/"))) return [];
  const names = (await readdir(join(dir, "snapshots")))
    .filter((name) => name.endsWith(".json") && !name.startsWith("diff-"))
    .sort();
  const out: SnapshotInfo[] = [];
  for (const name of names) {
    const rel = `snapshots/${name}`;
    const parsed = parseWith(SnapshotFileSchema, await loadJson(dir, rel), rel);
    if (!parsed.ok) throw new UsageError(parsed.problems.map(formatProblem));
    if (`${parsed.value.tag}.json` !== name)
      throw new UsageError([`${rel}: its tag is ${parsed.value.tag}`]);
    out.push(parsed.value);
  }
  return out;
}

function makeProbe(dir: string, rehearsal: Rehearsal, snapshots: SnapshotInfo[]): EvidenceProbe {
  for (const { name, path } of reposOf(rehearsal)) {
    if (within(dir, resolve(dir, path))) {
      throw new UsageError([
        `rehearsal.yaml → ${name}: cannot be the rehearsal folder or live inside it`,
      ]);
    }
  }
  return {
    image: (path) => isImageInside(dir, path),
    // Code inside the rehearsal folder (when it lives in the repo) is not product code.
    codeLines: (declared, path) => {
      const repo = resolve(dir, declared);
      if (within(dir, join(repo, path))) return null;
      const text = readTextInsideSync(repo, path);
      return text === null ? null : text.replace(/\n$/, "").split("\n").length;
    },
    snapshots,
    diffFile: (from, to) => isRegularInside(dir, `snapshots/diff-${from}-${to}.txt`),
  };
}

/** Notices shared by seal and check: unfilled bets and doubtful checkouts. */
export async function integrityNotices(dir: string, rehearsal: Rehearsal): Promise<string[]> {
  const bets = await readInside(dir, "bets.md");
  const notice = betsNotice(bets === null ? null : bets.toString("utf8"));
  return [...(notice === null ? [] : [notice]), ...checkoutNotices(dir, rehearsal)];
}

export async function runCheck(
  dir: string,
): Promise<{ loaded: LoadedRehearsal; result: CheckResult }> {
  const loaded = await loadRehearsal(dir);
  const { rehearsal, sheets } = loaded;
  const result = checkReport({
    rehearsal,
    sheets,
    seal: await loadJson(dir, "seal.json"),
    report: await loadJson(dir, "report.json"),
    manifest: await currentManifest(dir),
    probe: makeProbe(dir, rehearsal, await loadSnapshots(dir)),
    notices: await integrityNotices(dir, rehearsal),
  });
  return { loaded, result };
}

export type CheckArgs = { readonly dir: string; readonly json: boolean };

function printJson(result: CheckResult, io: Io): number {
  if (!result.ok) {
    io.out(JSON.stringify({ ok: false, exit: EXIT.usage, problems: result.problems }, null, 2));
    return EXIT.usage;
  }
  const sheets = result.sheets.map((s) => ({
    id: s.sheet.id,
    customer: s.sheet.customer,
    verdict: s.computed.verdict,
    reasons: s.computed.reasons,
    blockers: s.computed.blockers,
    insufficient: s.computed.insufficient,
    conditions: s.computed.conditions,
  }));
  io.out(JSON.stringify({ ok: true, exit: result.exit, sheets, notices: result.notices }, null, 2));
  return result.exit;
}

async function runForJson(dir: string): Promise<CheckResult> {
  try {
    return (await runCheck(dir)).result;
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    const problems = error.lines.map((line) => {
      const at = line.indexOf(": ");
      return at < 0
        ? { where: dir, message: line }
        : { where: line.slice(0, at), message: line.slice(at + 2) };
    });
    return { ok: false, problems };
  }
}

export async function checkCommand(args: CheckArgs, io: Io): Promise<number> {
  if (args.json) return printJson(await runForJson(args.dir), io);
  const { result } = await runCheck(args.dir);
  if (!result.ok) {
    throw new UsageError([
      `invalid report: ${result.problems.length} problem(s)`,
      ...result.problems.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  for (const s of result.sheets) {
    io.out(`${s.sheet.id} · ${s.sheet.customer}: ${s.computed.verdict}`);
    for (const reason of s.computed.blockers) io.out(`  blocks: ${reason}`);
    for (const reason of s.computed.insufficient) io.out(`  insufficient evidence: ${reason}`);
    for (const condition of s.computed.conditions) io.out(`  condition: ${condition}`);
  }
  for (const notice of result.notices) io.err(`notice: ${notice}`);
  io.out(`Report checks out. Next: paperfolk report --dir ${relative(io.cwd, args.dir) || "."}`);
  return result.exit;
}
