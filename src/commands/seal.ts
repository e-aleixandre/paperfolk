import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { formatProblem, parseWith } from "../core/issues.js";
import { type Manifest, type Seal, SealSchema, SnapshotTagSchema } from "../core/schemas.js";
import { describeDrift, driftOf, hasDrift } from "../core/seal.js";
import { UsageError, writeAtomic } from "../fsx.js";
import { EXIT, type Io } from "../io.js";
import { currentManifest, loadJson, loadRehearsal } from "../load.js";
import { inspectIntegrity } from "./check.js";

// paperfolk seal: fixes, before any customer opens a browser, what was sold
// (sheets), what the rehearsal is (rehearsal.yaml), what the owner bet
// (bets.md) and what the code pass predicted (arm-a.md). Re-sealing a
// changed set needs --force and keeps the previous seal in `history`.

export type SealArgs = {
  readonly dir: string;
  readonly force: boolean;
  readonly dryRun: boolean;
};

async function previousSeal(dir: string, force: boolean, io: Io): Promise<Seal | null> {
  const raw = await loadJson(dir, "seal.json");
  if (raw === null) return null;
  const parsed = parseWith(SealSchema, raw, "seal.json");
  if (parsed.ok) return parsed.value;
  if (force) {
    io.err("notice: seal.json was damaged; replacing it (its history is lost).");
    return null;
  }
  throw new UsageError([
    ...parsed.problems.map(formatProblem),
    "seal.json is damaged; re-seal with --force if you know why.",
  ]);
}

async function snapshotsTaken(dir: string): Promise<string[]> {
  try {
    const names = await readdir(join(dir, "snapshots"));
    return names
      .filter((name) => name.endsWith(".json") && !name.startsWith("diff-"))
      .map((name) => name.slice(0, -".json".length))
      .filter((tag) => SnapshotTagSchema.safeParse(tag).success)
      .sort();
  } catch {
    return [];
  }
}

// --dry-run: everything seal would refuse, refused now; nothing is written.
async function dryRun(dir: string, files: Manifest, sheets: number, io: Io): Promise<number> {
  const raw = await loadJson(dir, "seal.json");
  io.out(
    `Valid · ${sheets} sheet(s) and rehearsal.yaml have no errors. seal.json was not written.`,
  );
  io.out("Would seal:");
  for (const name of Object.keys(files)) io.out(`  ${name}`);
  const previous = raw === null ? null : SealSchema.safeParse(raw);
  if (previous?.success === true && hasDrift(driftOf(previous.data.files, files))) {
    io.out(
      "A different seal already exists: re-sealing will need --force and will be kept in the history.",
    );
    const taken = await snapshotsTaken(dir);
    if (taken.length > 0)
      io.out(`With ${taken.join(", ")} already taken: the report will show it.`);
  } else if (previous?.success === true) {
    io.out(`The seal of ${previous.data.sealed_at} still holds.`);
  } else if (previous !== null) {
    io.out("seal.json is damaged: the real seal will need --force.");
  }
  return EXIT.ok;
}

export async function sealCommand(args: SealArgs, io: Io): Promise<number> {
  const loaded = await loadRehearsal(args.dir);
  const { rehearsal } = loaded;
  const { sheets } = loaded;
  const files = await currentManifest(args.dir);
  const { notices } = await inspectIntegrity(args.dir, rehearsal);
  for (const notice of notices) io.err(`notice: ${notice}`);
  if (args.dryRun) return dryRun(args.dir, files, sheets.length, io);
  const previous = await previousSeal(args.dir, args.force, io);
  let history: Seal["history"] = [];
  if (previous !== null) {
    const drift = driftOf(previous.files, files);
    if (!hasDrift(drift)) {
      io.out(`No changes: the seal of ${previous.sealed_at} still holds.`);
      return EXIT.ok;
    }
    if (!args.force) {
      throw new UsageError([
        ...describeDrift(drift),
        "What was sealed is no longer what is on disk. If the change is legitimate,",
        "re-seal with --force: the previous seal is kept in seal.json → history.",
      ]);
    }
    const changes = describeDrift(drift);
    const taken = await snapshotsTaken(args.dir);
    const { sealed_at, files: sealedFiles } = previous;
    history = [
      ...previous.history,
      { sealed_at, files: sealedFiles, changes, prior_snapshots: taken },
    ];
    for (const line of changes) io.err(`notice: ${line}`);
    if (taken.length > 0) {
      io.err(`notice: re-sealing with ${taken.join(", ")} already taken; the report will show it.`);
    }
  }
  // The first seal decides: a re-seal neither turns the rule off nor imposes it
  // on an older record.
  const required = previous === null || previous.complaints_required === true;
  const seal: Seal = {
    paperfolk_seal: 1,
    sealed_at: new Date().toISOString(),
    ...(required && { complaints_required: true }),
    files,
    history,
  };
  await writeAtomic(join(args.dir, "seal.json"), `${JSON.stringify(seal, null, 2)}\n`);
  io.out(`Sealed ${seal.sealed_at} · ${sheets.length} valid sheet(s):`);
  for (const [name, hash] of Object.entries(files)) io.out(`  ${hash.slice(0, 12)}  ${name}`);
  return EXIT.ok;
}
