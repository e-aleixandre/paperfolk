import { readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import type { CheckResult, EvidenceProbe, SnapshotInfo } from "../core/check.js";
import { checkReport } from "../core/check.js";
import { complaintsLine, type DiaryFile } from "../core/complaints.js";
import { betsNotice, sameRevisionNotice } from "../core/integrity.js";
import { formatProblem, type Problem, parseWith } from "../core/issues.js";
import { type Rehearsal, SnapshotFileSchema } from "../core/schemas.js";
import { nameProblems, scanFile } from "../core/secrets.js";
import { WORSE_QUESTION, type Worse } from "../core/worse.js";
import {
  assertPlainDir,
  isRegularInside,
  readInside,
  readTextInsideSync,
  UsageError,
  within,
} from "../fsx.js";
import { inspectCheckouts, reposOf } from "../git.js";
import { isImageInside } from "../images.js";
import { EXIT, type Io, shellArg } from "../io.js";
import {
  currentManifest,
  type LoadedRehearsal,
  loadJson,
  loadRehearsal,
  parseJson,
  sheetFiles,
} from "../load.js";

// paperfolk check: loads the rehearsal, gives the pure judge (core/check.ts)
// a read-only view of the disk, and prints its decision. Shared with report,
// which refuses to render a report that does not pass.

function snapshot(raw: Buffer, rel: string): SnapshotInfo {
  const parsed = parseWith(SnapshotFileSchema, parseJson(raw, rel), rel);
  if (!parsed.ok) throw new UsageError(parsed.problems.map(formatProblem));
  if (`snapshots/${parsed.value.tag}.json` !== rel) {
    throw new UsageError([`${rel}: its tag is ${parsed.value.tag}`]);
  }
  return parsed.value;
}

function makeProbe(
  dir: string,
  rehearsal: Rehearsal,
  snapshots: SnapshotInfo[],
  image: EvidenceProbe["image"],
): EvidenceProbe {
  for (const { name, path } of reposOf(rehearsal)) {
    if (within(dir, resolve(dir, path))) {
      throw new UsageError([
        `rehearsal.yaml → ${name}: cannot be the rehearsal folder or live inside it`,
      ]);
    }
  }
  return {
    image,
    // Code inside the rehearsal folder (when it lives in the repo) is not product code.
    codeLines: (declared, path) => {
      const repo = resolve(dir, declared);
      if (within(dir, join(repo, path))) return null;
      const text = readTextInsideSync(repo, path);
      if (text === null) return null;
      return text === "" ? 0 : text.replace(/\n$/, "").split("\n").length;
    },
    snapshots,
    diffFile: (from, to) => isRegularInside(dir, `snapshots/diff-${from}-${to}.txt`),
  };
}

/** Shared by seal and check: unfilled bets and doubtful checkouts. */
export async function inspectIntegrity(dir: string, rehearsal: Rehearsal) {
  const bets = await readInside(dir, "bets.md");
  const { notices, doubtful } = inspectCheckouts(dir, rehearsal);
  const { product, baseline } = rehearsal;
  const own = [
    betsNotice(bets === null ? null : bets.toString("utf8")),
    sameRevisionNotice(product.revision, baseline?.revision),
  ];
  return { notices: [...own.filter((notice) => notice !== null), ...notices], doubtful };
}

// Every file under `folder`, subfolders included. A symlink is listed as a
// file, so reading it is refused instead of followed. Finder leaves a binary
// .DS_Store in any folder it opens; nothing ever reads it.
async function filesUnder(dir: string, folder: string): Promise<string[]> {
  if (!(await assertPlainDir(join(dir, folder), `${folder}/`))) return [];
  const entries = await readdir(join(dir, folder), { withFileTypes: true });
  const found: string[] = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const rel = `${folder}/${entry.name}`;
    if (entry.isDirectory()) found.push(...(await filesUnder(dir, rel)));
    else if (entry.name !== ".DS_Store") found.push(rel);
  }
  return found;
}

const isSnapshotJson = (rel: string): boolean =>
  rel.startsWith("snapshots/") &&
  !rel.startsWith("snapshots/diff-") &&
  rel.split("/").length === 2 &&
  rel.endsWith(".json");

// Scan every file that can reach the report before parsing any of them: a
// parse error could quote a credential. Keep the scanned JSON bytes
// for parsing so large snapshots do not have to be read again.
async function loadRecords(dir: string) {
  const files = [
    "rehearsal.yaml",
    ...(await sheetFiles(dir)),
    "report.json",
    ...(await filesUnder(dir, "snapshots")),
    ...(await filesUnder(dir, "diaries")),
  ];
  const problems: Problem[] = [];
  const pending: Array<{ rel: string; raw: Buffer }> = [];
  const diaries: DiaryFile[] = [];
  for (const rel of files) {
    const named = nameProblems(rel);
    problems.push(...named);
    if (named.length) continue;
    const raw = await readInside(dir, rel);
    if (raw === null) continue;
    problems.push(...scanFile(raw, rel));
    if (rel === "report.json" || isSnapshotJson(rel)) pending.push({ rel, raw });
    if (rel.startsWith("diaries/")) diaries.push({ file: rel, text: raw.toString("utf8") });
  }
  if (problems.length > 0) throw new UsageError(problems.map(formatProblem));
  const snapshots = pending
    .filter(({ rel }) => rel !== "report.json")
    .map(({ rel, raw }) => snapshot(raw, rel));
  const found = pending.find(({ rel }) => rel === "report.json");
  return { report: found ? parseJson(found.raw, "report.json") : null, snapshots, diaries };
}

export async function runCheck(
  dir: string,
  image: EvidenceProbe["image"] = (path) => isImageInside(dir, path),
): Promise<{ loaded: LoadedRehearsal; result: CheckResult }> {
  const { report, snapshots, diaries } = await loadRecords(dir);
  const loaded = await loadRehearsal(dir);
  const { rehearsal, sheets } = loaded;
  const result = checkReport({
    rehearsal,
    sheets,
    seal: await loadJson(dir, "seal.json"),
    report,
    manifest: await currentManifest(dir),
    probe: makeProbe(dir, rehearsal, snapshots, image),
    diaries,
    ...(await inspectIntegrity(dir, rehearsal)),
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
  const { exit, notices, worse } = result;
  // Only with a baseline, so any other record keeps the same document.
  const body = { ok: true, exit, sheets, ...(worse !== null && { worse }), notices };
  io.out(JSON.stringify(body, null, 2));
  return result.exit;
}

function printWorse(worse: Worse, io: Io): void {
  io.out(`${WORSE_QUESTION} ${worse.headline}.`);
  if (worse.new.length > 0) io.out(`  new: ${worse.new.join(", ")}`);
  if (worse.unchecked.length > 0) io.out(`  origin not checked: ${worse.unchecked.join(", ")}`);
  for (const detail of worse.details) io.out(`  ${detail}`);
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
  if (result.worse !== null) printWorse(result.worse, io);
  if (result.complaints !== null) io.out(complaintsLine(result.complaints));
  for (const notice of result.notices) io.err(`notice: ${notice}`);
  const dirArg = `--dir=${shellArg(relative(io.cwd, args.dir) || ".")}`;
  io.out(`Report checks out. Next: npx paperfolk report ${dirArg}`);
  return result.exit;
}
