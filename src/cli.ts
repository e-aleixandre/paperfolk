#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkCommand } from "./commands/check.js";
import { coverageCommand } from "./commands/coverage.js";
import { initCommand } from "./commands/init.js";
import { reportCommand } from "./commands/report.js";
import { sealCommand } from "./commands/seal.js";
import { snapshotCommand } from "./commands/snapshot.js";
import { codeOf, UsageError } from "./fsx.js";
import { EXIT, type Io, VERSION } from "./io.js";

// Entry point: five deterministic commands, nothing else. Paperfolk never
// calls a model and never opens a browser; the agents do, following SKILL.md.

const USAGE = `paperfolk ${VERSION} · ensayo general de pre-lanzamiento

Uso:
  paperfolk init [--out <dir>] [--force] [--map]  crea la carpeta del ensayo y SKILL.md
                                                  (--map añade mapa.yaml)
  paperfolk seal [--dir <dir>] [--force] [--dry-run]
                                                  valida y sella fichas, apuestas y brazo-a.md
                                                  (--dry-run solo valida, no escribe)
  paperfolk snapshot <tag> [--dir <dir>] [--diff <tag-previo>] [--after-intervention]
                                                  lee el estado (solo lectura) y lo compara
  paperfolk check [--dir <dir>] [--json]          juzga acta.json y calcula el veredicto
  paperfolk report [--dir <dir>] [--out <file>]   genera acta.html (1 página)
  paperfolk coverage --map <mapa.yaml> --runs <dir1,dir2,...> [--out <file>] [--json]
                                                  suma varios ensayos contra el mapa: mapa.html
  paperfolk --version                             versión y commit del binario

Códigos de salida: 0 entregar (con o sin ayuda) · 1 algún cliente no se entrega ·
3 sin base para decidir · 2 error de configuración, validación o integridad.`;

const DIR = { dir: { type: "string", default: "." } } as const;
const FORCE = { force: { type: "boolean", default: false } } as const;

function expect(positionals: ReadonlyArray<string>, count: number): void {
  if (positionals.length !== count) {
    const what = count === 0 ? "ningún argumento suelto" : "una etiqueta <tag>";
    throw new UsageError([`se esperaba ${what}`, "", USAGE]);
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
    throw new UsageError([
      "coverage necesita --map <mapa.yaml> y --runs <dir1,dir2,...>",
      "",
      USAGE,
    ]);
  }
  const runs = values.runs
    .split(",")
    .map((run) => run.trim())
    .filter((run) => run !== "");
  return coverageCommand({ map: values.map, runs, out: values.out, json: values.json }, io);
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
        options: { ...DIR, out: { type: "string" } },
      });
      expect(positionals, 0);
      const out = values.out === undefined ? undefined : at(values.out);
      return reportCommand({ dir: at(values.dir), out }, io);
    }
    case "coverage":
      return coverage(args, io);
    default:
      throw new UsageError([`comando desconocido: ${command}`, "", USAGE]);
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
    return `${VERSION} (${commit}${dirty ? ", con cambios sin commit" : ""})`;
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
      `paperfolk: error interno: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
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
