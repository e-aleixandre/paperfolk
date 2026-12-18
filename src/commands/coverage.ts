import { realpathSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { parse as parseYaml } from "yaml";
import { type Cobertura, cobertura, type Ensayado, huecos, porcentaje } from "../core/coverage.js";
import { formatProblem, parseWith } from "../core/issues.js";
import { ESTADO_LABEL, renderMapa } from "../core/mapa-html.js";
import { type Mapa, MapaSchema } from "../core/schemas.js";
import { codeOf, isRegularInside, UsageError, writeAtomic } from "../fsx.js";
import { EXIT, type Io, VERSION } from "../io.js";
import { runCheck } from "./check.js";

// paperfolk coverage: re-judges every rehearsal folder given in --runs with
// the same rules as check, refuses any that does not pass, and adds their
// promises up against mapa.yaml. It writes mapa.html and nothing else.

export type CoverageArgs = {
  readonly map: string;
  readonly runs: ReadonlyArray<string>;
  readonly out: string | undefined;
  readonly json: boolean;
};

async function loadMapa(path: string, shown: string): Promise<Mapa> {
  let value: unknown;
  try {
    value = parseYaml(await readFile(path, "utf8"));
  } catch (error) {
    if (codeOf(error) === "ENOENT") throw new UsageError([`${shown}: no existe`]);
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    throw new UsageError([`${shown}: no se puede leer (${reason})`]);
  }
  const parsed = parseWith(MapaSchema, value, shown);
  if (!parsed.ok) throw new UsageError(parsed.problemas.map(formatProblem));
  return parsed.value;
}

// Link an acta.html only when it was generated after the acta.json it shows.
function currentActa(dir: string): boolean {
  if (!isRegularInside(dir, "acta.html")) return false;
  return statSync(join(dir, "acta.html")).mtimeMs >= statSync(join(dir, "acta.json")).mtimeMs;
}

async function loadRun(dir: string, shown: string, out: string): Promise<Ensayado> {
  let checked: Awaited<ReturnType<typeof runCheck>>;
  try {
    checked = await runCheck(dir);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    throw new UsageError([
      `${shown}: el ensayo no pasa paperfolk check`,
      ...error.lines.map((l) => `  ${l}`),
    ]);
  }
  const { rehearsal, result } = checked;
  if (!result.ok) {
    throw new UsageError([
      `${shown}: acta inválida (${result.problemas.length} problema(s)); corrígela con paperfolk check`,
      ...result.problemas.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  const acta = currentActa(dir)
    ? relative(dirname(out), join(dir, "acta.html")).split(sep).join("/")
    : null;
  const { revision } = rehearsal.ensayo.producto;
  return { nombre: shown, revision, fichas: result.fichas, acta, avisos: result.avisos };
}

function printSummary(c: Extract<Cobertura, { ok: true }>, out: string, io: Io): void {
  const { resumen } = c;
  const p = (n: number) => `${porcentaje(n, resumen)} %`;
  io.out(
    `${c.mapa.producto} · ${c.ensayos.length} ensayo(s) · ${resumen.total} capacidades (${resumen.aplicables} ensayables)`,
  );
  io.out(`  cubiertas:   ${p(resumen.cubiertas)} (${resumen.cubiertas})`);
  io.out(`  verificadas: ${p(resumen.porEstado.verificada)} (${resumen.porEstado.verificada})`);
  const fallidas = porcentaje(resumen.porEstado.fallida, resumen, true);
  io.out(`  fallidas:    ${fallidas} % (${resumen.porEstado.fallida})`);
  io.out(
    `  parciales o tras intervención: ${resumen.porEstado.parcial + resumen.porEstado.tras_intervencion} · no ensayables: ${resumen.porEstado.no_ensayable}`,
  );
  const open = huecos(c.capacidades);
  io.out(open.length === 0 ? "Sin huecos pendientes." : `Huecos pendientes (${open.length}):`);
  for (const h of open) {
    io.out(
      `  ${ESTADO_LABEL[h.estado].toLowerCase()} · ${h.capacidad.id}${h.capacidad.critica ? " · crítica" : ""} · ${h.capacidad.titulo}`,
    );
  }
  for (const aviso of c.avisos) io.err(`aviso: ${aviso}`);
  io.out(relative(io.cwd, out) || out);
}

function asJson(c: Extract<Cobertura, { ok: true }>) {
  return {
    ok: true,
    producto: c.mapa.producto,
    resumen: {
      ...c.resumen,
      pct_cubiertas: porcentaje(c.resumen.cubiertas, c.resumen),
      pct_verificadas: porcentaje(c.resumen.porEstado.verificada, c.resumen),
      pct_fallidas: porcentaje(c.resumen.porEstado.fallida, c.resumen, true),
    },
    capacidades: c.capacidades.map((x) => ({
      id: x.capacidad.id,
      estado: x.estado,
      conflicto: x.conflicto,
      intentos: x.intentos,
    })),
    huecos: huecos(c.capacidades).map((x) => x.capacidad.id),
    avisos: c.avisos,
  };
}

function uniqueRuns(args: CoverageArgs, io: Io): Array<{ dir: string; shown: string }> {
  if (args.runs.length === 0)
    throw new UsageError(["--runs necesita al menos una carpeta de ensayo"]);
  const seen = new Map<string, string>();
  return args.runs.map((run) => {
    const dir = resolve(io.cwd, run);
    const shown = relative(io.cwd, dir) || basename(dir);
    let real: string;
    try {
      real = realpathSync(dir);
    } catch {
      throw new UsageError([`${shown}: no existe`]);
    }
    const twin = seen.get(real);
    if (twin !== undefined)
      throw new UsageError([`${shown} es el mismo ensayo que ${twin}: se contaría dos veces`]);
    seen.set(real, shown);
    return { dir, shown };
  });
}

export async function coverageCommand(args: CoverageArgs, io: Io): Promise<number> {
  const mapPath = resolve(io.cwd, args.map);
  const out = resolve(io.cwd, args.out ?? join(dirname(mapPath), "mapa.html"));
  if (!out.endsWith(".html")) throw new UsageError(["--out tiene que ser un archivo .html"]);
  const mapa = await loadMapa(mapPath, relative(io.cwd, mapPath) || mapPath);
  const ensayos: Ensayado[] = [];
  for (const run of uniqueRuns(args, io)) ensayos.push(await loadRun(run.dir, run.shown, out));
  const result = cobertura(mapa, ensayos);
  if (!result.ok) {
    throw new UsageError([
      `cobertura inválida: ${result.problemas.length} problema(s)`,
      ...result.problemas.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  const page = renderMapa({ cobertura: result, version: VERSION });
  try {
    await writeAtomic(out, page);
  } catch (error) {
    throw new UsageError([`no se puede escribir ${out} (${codeOf(error)})`]);
  }
  if (args.json) {
    io.out(JSON.stringify(asJson(result), null, 2));
  } else {
    printSummary(result, out, io);
  }
  return EXIT.ok;
}
