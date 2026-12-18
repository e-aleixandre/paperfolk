import { readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import type { CheckResult, EvidenceProbe, SnapshotInfo } from "../core/check.js";
import { checkActa } from "../core/check.js";
import { avisoApuestas } from "../core/integridad.js";
import { formatProblem, parseWith } from "../core/issues.js";
import { type Ensayo, SnapshotFileSchema } from "../core/schemas.js";
import {
  assertPlainDir,
  isImageInside,
  isRegularInside,
  readInside,
  readTextInsideSync,
  UsageError,
  within,
} from "../fsx.js";
import { avisosCheckouts, reposDe } from "../git.js";
import { EXIT, type Io } from "../io.js";
import { currentManifest, loadJson, loadRehearsal, type Rehearsal } from "../load.js";

// paperfolk check: loads the rehearsal, gives the pure judge (core/check.ts)
// a read-only view of the disk, and prints its decision. Shared with report,
// which refuses to render a record that does not pass.

async function loadSnapshots(dir: string): Promise<SnapshotInfo[]> {
  if (!(await assertPlainDir(join(dir, "snapshots"), "snapshots/"))) return [];
  const names = (await readdir(join(dir, "snapshots")))
    .filter((name) => name.endsWith(".json") && !name.startsWith("diff-"))
    .sort();
  const out: SnapshotInfo[] = [];
  for (const name of names) {
    const rel = `snapshots/${name}`;
    const parsed = parseWith(SnapshotFileSchema, await loadJson(dir, rel), rel);
    if (!parsed.ok) throw new UsageError(parsed.problemas.map(formatProblem));
    if (`${parsed.value.tag}.json` !== name)
      throw new UsageError([`${rel}: su etiqueta es ${parsed.value.tag}`]);
    out.push(parsed.value);
  }
  return out;
}

function makeProbe(dir: string, ensayo: Ensayo, snapshots: SnapshotInfo[]): EvidenceProbe {
  for (const { nombre, ruta } of reposDe(ensayo)) {
    if (within(dir, resolve(dir, ruta))) {
      throw new UsageError([
        `ensayo.yaml → ${nombre}: no puede ser la carpeta del ensayo ni estar dentro de ella`,
      ]);
    }
  }
  return {
    image: (ruta) => isImageInside(dir, ruta),
    // Code inside the rehearsal folder (when it lives in the repo) is not product code.
    codeLines: (declared, ruta) => {
      const repo = resolve(dir, declared);
      if (within(dir, join(repo, ruta))) return null;
      const text = readTextInsideSync(repo, ruta);
      return text === null ? null : text.replace(/\n$/, "").split("\n").length;
    },
    snapshots,
    diffFile: (de, a) => isRegularInside(dir, `snapshots/diff-${de}-${a}.txt`),
  };
}

/** Notices shared by seal and check: unfilled bets and doubtful checkouts. */
export async function integrityNotices(dir: string, rehearsal: Rehearsal): Promise<string[]> {
  const apuestas = await readInside(dir, "apuestas.md");
  const aviso = avisoApuestas(apuestas === null ? null : apuestas.toString("utf8"));
  return [...(aviso === null ? [] : [aviso]), ...avisosCheckouts(dir, rehearsal.ensayo)];
}

export async function runCheck(
  dir: string,
): Promise<{ rehearsal: Rehearsal; result: CheckResult }> {
  const rehearsal = await loadRehearsal(dir);
  const result = checkActa({
    ensayo: rehearsal.ensayo,
    fichas: rehearsal.fichas,
    seal: await loadJson(dir, "seal.json"),
    acta: await loadJson(dir, "acta.json"),
    manifest: await currentManifest(dir),
    probe: makeProbe(dir, rehearsal.ensayo, await loadSnapshots(dir)),
    avisos: await integrityNotices(dir, rehearsal),
  });
  return { rehearsal, result };
}

export type CheckArgs = { readonly dir: string; readonly json: boolean };

function printJson(result: CheckResult, io: Io): number {
  if (!result.ok) {
    io.out(JSON.stringify({ ok: false, exit: EXIT.usage, problemas: result.problemas }, null, 2));
    return EXIT.usage;
  }
  const fichas = result.fichas.map((f) => ({
    id: f.ficha.id,
    cliente: f.ficha.cliente,
    veredicto: f.calculo.veredicto,
    motivos: f.calculo.motivos,
    bloqueos: f.calculo.bloqueos,
    sin_base: f.calculo.sinBase,
    condiciones: f.calculo.condiciones,
  }));
  io.out(JSON.stringify({ ok: true, exit: result.exit, fichas, avisos: result.avisos }, null, 2));
  return result.exit;
}

async function runForJson(dir: string): Promise<CheckResult> {
  try {
    return (await runCheck(dir)).result;
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    const problemas = error.lines.map((line) => {
      const at = line.indexOf(": ");
      return at < 0
        ? { donde: dir, mensaje: line }
        : { donde: line.slice(0, at), mensaje: line.slice(at + 2) };
    });
    return { ok: false, problemas };
  }
}

export async function checkCommand(args: CheckArgs, io: Io): Promise<number> {
  if (args.json) return printJson(await runForJson(args.dir), io);
  const { result } = await runCheck(args.dir);
  if (!result.ok) {
    throw new UsageError([
      `acta inválida: ${result.problemas.length} problema(s)`,
      ...result.problemas.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  for (const f of result.fichas) {
    io.out(`${f.ficha.id} · ${f.ficha.cliente}: ${f.calculo.veredicto}`);
    for (const motivo of f.calculo.bloqueos) io.out(`  bloquea: ${motivo}`);
    for (const motivo of f.calculo.sinBase) io.out(`  sin base: ${motivo}`);
    for (const condicion of f.calculo.condiciones) io.out(`  condición: ${condicion}`);
  }
  for (const aviso of result.avisos) io.err(`aviso: ${aviso}`);
  io.out(`Acta íntegra. Siguiente: paperfolk report --dir ${relative(io.cwd, args.dir) || "."}`);
  return result.exit;
}
