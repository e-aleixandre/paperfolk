#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkCommand } from "./commands/check.js";
import { compareCommand } from "./commands/compare.js";
import { coverageCommand } from "./commands/coverage.js";
import { initCommand } from "./commands/init.js";
import { reportCommand } from "./commands/report.js";
import { sealCommand } from "./commands/seal.js";
import { snapshotCommand } from "./commands/snapshot.js";
import { codeOf, UsageError } from "./fsx.js";
import { EXIT, type Io, VERSION } from "./io.js";

// Entry point: seven deterministic commands, nothing else. Paperfolk never
// calls a model and never opens a browser; the agents do, following SKILL.md.

const USAGE = `paperfolk ${VERSION} · pre-launch dress rehearsal

Usage:
  npx paperfolk init [--out <dir>] [--force] [--map]   create the rehearsal folder and SKILL.md
                                                      (--map adds map.yaml)
  npx paperfolk seal [--dir <dir>] [--force] [--dry-run]
                                                      validate and seal sheets, bets and arm-a.md
                                                      (--dry-run only validates, writes nothing)
  npx paperfolk snapshot <tag> [--dir <dir>] [--diff <prior-tag>] [--after-intervention]
                                                      read the state (read-only) and compare it
  npx paperfolk check [--dir <dir>] [--json]           judge report.json and compute the verdict
  npx paperfolk report [--dir <dir>] [--out <file>] [--embed]
                                                      render report.html (--embed inlines screenshots)
  npx paperfolk coverage --map <map.yaml> --runs <dir1,dir2,...> [--out <file>] [--json]
                                                      add up several rehearsals against the map: coverage.html
  npx paperfolk compare --before <dir> --after <dir> [--out <file>] [--json]
  npx paperfolk compare --map <map.yaml> --before <dir1,...> --after <dir1,...> [--out <file>] [--json]
                                                      what got better or worse between two runs
                                                      (--out writes compare.html)
  npx paperfolk --version, -v                          version and commit of the binary

Exit codes: compare: 0 no regressions · 1 at least one regression · 2 error.
Otherwise: 0 ship (with or without help) · 1 at least one customer: do not ship ·
3 insufficient evidence · 2 configuration, validation or integrity error.`;

const DIR = { dir: { type: "string", default: "." } } as const;
const FORCE = { force: { type: "boolean", default: false } } as const;

function expect(positionals: ReadonlyArray<string>, count: number): void {
  if (positionals.length !== count) {
    const what = count === 0 ? "no positional arguments" : "a <tag>";
    throw new UsageError([`expected ${what}`, "", USAGE]);
  }
}

function coverage(args: string[], io: Io): Promise<number> {
  const options = {
    map: { type: "string" },
    runs: { type: "string" },
    out: { type: "string" },
    json: { type: "boolean", default: false },
  } as const;
  const { values, positionals } = parseArgs({
    args,
    strict: true,
    allowPositionals: true,
    options,
  });
  expect(positionals, 0);
  if (values.map === undefined || values.runs === undefined) {
    throw new UsageError(["coverage needs --map <map.yaml> and --runs <dir1,dir2,...>", "", USAGE]);
  }
  const runs = values.runs
    .split(",")
    .map((run) => run.trim())
    .filter((run) => run !== "");
  return coverageCommand({ map: values.map, runs, out: values.out, json: values.json }, io);
}

function compare(args: string[], io: Io): Promise<number> {
  const options = {
    before: { type: "string" },
    after: { type: "string" },
    map: { type: "string" },
    out: { type: "string" },
    json: { type: "boolean", default: false },
  } as const;
  const { values, positionals } = parseArgs({
    args,
    strict: true,
    allowPositionals: true,
    options,
  });
  expect(positionals, 0);
  const { before, after } = values;
  if (before === undefined || after === undefined) {
    throw new UsageError(["compare needs --before <dir> and --after <dir>", "", USAGE]);
  }
  return compareCommand({ before, after, map: values.map, out: values.out, json: values.json }, io);
}

async function dispatch(command: string, args: string[], io: Io): Promise<number> {
  const at = (dir: string) => resolve(io.cwd, dir);
  const parse = { args, strict: true, allowPositionals: true } as const;
  switch (command) {
    case "init": {
      const options = {
        out: { type: "string", default: "paperfolk-rehearsal" },
        map: { type: "boolean", default: false },
        ...FORCE,
      } as const;
      const { values, positionals } = parseArgs({ ...parse, options });
      expect(positionals, 0);
      return initCommand({ out: values.out, force: values.force, map: values.map }, io);
    }
    case "seal": {
      const options = { ...DIR, ...FORCE, "dry-run": { type: "boolean", default: false } } as const;
      const { values, positionals } = parseArgs({ ...parse, options });
      expect(positionals, 0);
      const dryRun = values["dry-run"];
      return sealCommand({ dir: at(values.dir), force: values.force, dryRun }, io);
    }
    case "snapshot": {
      const options = {
        ...DIR,
        diff: { type: "string" },
        "after-intervention": { type: "boolean", default: false },
      } as const;
      const { values, positionals } = parseArgs({ ...parse, options });
      expect(positionals, 1);
      const tag = String(positionals[0]);
      const { diff, "after-intervention": afterIntervention } = values;
      return snapshotCommand({ dir: at(values.dir), tag, diff, afterIntervention }, io);
    }
    case "check": {
      const options = { ...DIR, json: { type: "boolean", default: false } } as const;
      const { values, positionals } = parseArgs({ ...parse, options });
      expect(positionals, 0);
      return checkCommand({ dir: at(values.dir), json: values.json }, io);
    }
    case "report": {
      const { values, positionals } = parseArgs({
        ...parse,
        options: { ...DIR, out: { type: "string" }, embed: { type: "boolean", default: false } },
      });
      expect(positionals, 0);
      const out = values.out === undefined ? undefined : at(values.out);
      return reportCommand({ dir: at(values.dir), out, embed: values.embed }, io);
    }
    case "coverage":
      return coverage(args, io);
    case "compare":
      return compare(args, io);
    default:
      throw new UsageError([`unknown command: ${command}`, "", USAGE]);
  }
}

// dist/build.json is written by the build; without it the version stays plain.
function versionLine(): string {
  try {
    const build: unknown = JSON.parse(
      readFileSync(new URL("./build.json", import.meta.url), "utf8"),
    );
    const commit =
      typeof build === "object" && build !== null ? Reflect.get(build, "commit") : null;
    const dirty =
      typeof build === "object" && build !== null && Reflect.get(build, "dirty") === true;
    if (typeof commit !== "string" || commit === "") return VERSION;
    return `${VERSION} (${commit}${dirty ? ", with uncommitted changes" : ""})`;
  } catch {
    return VERSION;
  }
}

export async function main(argv: string[], io: Io): Promise<number> {
  const [command, ...args] = argv;
  if (command === undefined || command === "--help" || command === "-h" || command === "help") {
    io.out(USAGE);
    return command === undefined ? EXIT.usage : EXIT.ok;
  }
  if (command === "--version" || command === "-v") {
    io.out(versionLine());
    return EXIT.ok;
  }
  try {
    return await dispatch(command, args, io);
  } catch (error) {
    if (error instanceof UsageError) {
      for (const line of error.lines) io.err(line);
      return EXIT.usage;
    }
    if (
      error instanceof TypeError &&
      "code" in error &&
      String(error.code).startsWith("ERR_PARSE_ARGS")
    ) {
      io.err(error.message);
      io.err("");
      io.err(USAGE);
      return EXIT.usage;
    }
    io.err(
      `paperfolk: internal error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
    );
    return EXIT.internal;
  }
}

// A closed pipe (paperfolk check | head) is not an error worth a stack trace.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error) => {
    if (codeOf(error) !== "EPIPE") throw error;
  });
}

const io: Io = {
  cwd: process.cwd(),
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
};

process.exitCode = await main(process.argv.slice(2), io);
