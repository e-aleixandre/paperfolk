import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { diffAsText, diffSnapshots, summarizeChanges } from "../core/diff.js";
import { formatProblem, parseWith } from "../core/issues.js";
import {
  type Rehearsal,
  type SnapshotFile,
  SnapshotFileSchema,
  SnapshotTagSchema,
} from "../core/schemas.js";
import {
  assertPlainDir,
  codeOf,
  isRegularInside,
  readInside,
  sha256,
  UsageError,
  writeAtomic,
} from "../fsx.js";
import { EXIT, type Io } from "../io.js";
import { loadJson, loadRehearsalConfig } from "../load.js";

// paperfolk snapshot <tag>: runs the read-only state reader declared in
// rehearsal.yaml (argv, never a shell string), stores its output under
// snapshots/<tag>.json and, with --diff, a deterministic diff against an
// earlier snapshot. The reader gets the tag as its last argument. When the
// snapshot already exists, --diff only recomputes the diff.

export type SnapshotArgs = {
  readonly dir: string;
  readonly tag: string;
  readonly diff: string | undefined;
  readonly afterIntervention: boolean;
};

const MAX_STDOUT = 32 * 1024 * 1024;
const MAX_STDERR = 64 * 1024;

function tagOf(value: string, label: string): string {
  const parsed = parseWith(SnapshotTagSchema, value, label);
  if (!parsed.ok) throw new UsageError(parsed.problems.map(formatProblem));
  return parsed.value;
}

type RunResult = { stdout: string; stderr: string; code: number | null; stop: string | null };

// Detached, so a timeout, an oversized output or a Ctrl-C on paperfolk
// kills the reader's whole process group (psql under bash, docker exec…).
function runReader(command: ReadonlyArray<string>, tag: string, dir: string, seconds: number) {
  return new Promise<RunResult>((done, fail) => {
    const [program = "", ...rest] = command;
    const child = spawn(program, [...rest, tag], {
      cwd: dir,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PAPERFOLK_TAG: tag, PAPERFOLK_READ_ONLY: "1" },
    });
    const out: Buffer[] = [];
    let size = 0;
    let stderr = "";
    let stop: string | null = null;
    const kill = (why: string) => {
      stop ??= why;
      try {
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch {
        // The group is already gone.
      }
    };
    const onSignal = () => kill("paperfolk was interrupted");
    process.once("SIGINT", onSignal).once("SIGTERM", onSignal);
    const timer = setTimeout(
      () => kill(`the state reader timed out after ${seconds} s and was stopped`),
      seconds * 1000,
    );
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_STDOUT)
        kill(`the state reader printed more than ${MAX_STDOUT / 1024 / 1024} MB`);
      else out.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-MAX_STDERR);
    });
    const finish = () => {
      clearTimeout(timer);
      process.off("SIGINT", onSignal).off("SIGTERM", onSignal);
    };
    child.on("error", (error) => {
      finish();
      fail(new UsageError([`cannot run ${program} (${codeOf(error)})`]));
    });
    child.on("close", (code) => {
      finish();
      done({ stdout: Buffer.concat(out).toString("utf8"), stderr, code, stop });
    });
  });
}

async function capture(rehearsal: Rehearsal, tag: string, dir: string): Promise<unknown> {
  const { command, timeout_seconds, format } = rehearsal.snapshot;
  const result = await runReader(command, tag, dir, timeout_seconds);
  const tail = result.stderr.trim().split("\n").slice(-5);
  if (result.stop !== null) throw new UsageError([result.stop]);
  if (result.code !== 0) {
    throw new UsageError([`the state reader exited with code ${result.code ?? "?"}`, ...tail]);
  }
  if (result.stdout.trim() === "")
    throw new UsageError(["the state reader printed nothing", ...tail]);
  if (format === "text") return result.stdout;
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new UsageError([
      "the state reader did not print valid JSON (snapshot.format: json)",
      ...tail,
    ]);
  }
}

/** SHA-256 of every reader argument that is a file of the rehearsal (snapshot.sh, reader.mjs…). */
async function readerHashes(rehearsal: Rehearsal, dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const part of rehearsal.snapshot.command) {
    const rel = relative(dir, resolve(dir, part));
    if (rel !== "" && !rel.startsWith("..") && isRegularInside(dir, rel)) {
      const raw = await readInside(dir, rel);
      if (raw !== null) out[rel] = sha256(raw);
    }
  }
  return out;
}

async function readSnapshot(dir: string, tag: string): Promise<SnapshotFile | null> {
  const raw = await loadJson(dir, `snapshots/${tag}.json`);
  if (raw === null) return null;
  const parsed = parseWith(SnapshotFileSchema, raw, `snapshots/${tag}.json`);
  if (!parsed.ok) throw new UsageError(parsed.problems.map(formatProblem));
  return parsed.value;
}

async function writeDiff(
  dir: string,
  prev: SnapshotFile,
  next: SnapshotFile,
  rehearsal: Rehearsal,
) {
  const { ignore_fields, label_field } = rehearsal.snapshot;
  const changes = diffSnapshots(prev.data, next.data, ignore_fields, label_field);
  const base = join(dir, "snapshots", `diff-${prev.tag}-${next.tag}`);
  const summary = summarizeChanges(changes);
  const diff = {
    paperfolk_diff: 1,
    from: prev.tag,
    to: next.tag,
    after_intervention: next.after_intervention,
    summary,
    changes,
  };
  await writeAtomic(`${base}.json`, `${JSON.stringify(diff, null, 2)}\n`);
  await writeAtomic(`${base}.txt`, diffAsText(prev.tag, next.tag, changes));
  return `snapshots/diff-${prev.tag}-${next.tag}.json (+ .txt) · ${summary}`;
}

async function take(args: SnapshotArgs, tag: string, rehearsal: Rehearsal): Promise<SnapshotFile> {
  const data = await capture(rehearsal, tag, args.dir);
  return {
    paperfolk_snapshot: 1,
    tag,
    taken_at: new Date().toISOString(),
    after_intervention: args.afterIntervention,
    marker: args.afterIntervention ? "AFTER_INTERVENTION" : null,
    command: [...rehearsal.snapshot.command],
    format: rehearsal.snapshot.format,
    reader_sha256: await readerHashes(rehearsal, args.dir),
    data,
  };
}

export async function snapshotCommand(args: SnapshotArgs, io: Io): Promise<number> {
  const tag = tagOf(args.tag, "<tag>");
  const prevTag = args.diff === undefined ? undefined : tagOf(args.diff, "--diff");
  if (prevTag === tag) throw new UsageError(["--diff must be an earlier snapshot"]);
  const rehearsal = await loadRehearsalConfig(args.dir);
  await assertPlainDir(join(args.dir, "snapshots"), "snapshots/");
  const prev = prevTag === undefined ? null : await readSnapshot(args.dir, prevTag);
  if (prevTag !== undefined && prev === null) {
    throw new UsageError([`snapshots/${prevTag}.json does not exist`]);
  }
  if (prev !== null && prev.format !== rehearsal.snapshot.format) {
    throw new UsageError([
      `${prev.tag} is ${prev.format} and snapshot.format is now ${rehearsal.snapshot.format}`,
    ]);
  }
  const existing = await readSnapshot(args.dir, tag);
  if (existing !== null && prev === null) {
    throw new UsageError([`snapshots/${tag}.json already exists; use another tag (e.g. ${tag}b)`]);
  }
  if (existing !== null && prev !== null) {
    if (Date.parse(prev.taken_at) >= Date.parse(existing.taken_at)) {
      throw new UsageError([
        `${prev.tag} is not earlier than ${tag}: --diff takes the previous snapshot`,
      ]);
    }
    io.out(`snapshots/${tag}.json already existed: only the diff is recomputed`);
    io.out(await writeDiff(args.dir, prev, existing, rehearsal));
    return EXIT.ok;
  }
  if ((await readInside(args.dir, "seal.json")) === null) {
    throw new UsageError([
      "no seal.json: seal the sheets before the first snapshot. From the rehearsal folder, run npx paperfolk seal",
    ]);
  }
  const snapshot = await take(args, tag, rehearsal);
  await mkdir(join(args.dir, "snapshots"), { recursive: true });
  const text = `${JSON.stringify(snapshot, null, 2)}\n`;
  await writeAtomic(join(args.dir, "snapshots", `${tag}.json`), text);
  io.out(`snapshots/${tag}.json${args.afterIntervention ? " · AFTER_INTERVENTION" : ""}`);
  if (prev !== null) io.out(await writeDiff(args.dir, prev, snapshot, rehearsal));
  return EXIT.ok;
}
