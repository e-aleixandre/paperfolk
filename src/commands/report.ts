import { dirname, relative, resolve, sep } from "node:path";
import { renderActa } from "../core/acta-html.js";
import { formatProblem } from "../core/issues.js";
import { codeOf, UsageError, writeAtomic } from "../fsx.js";
import { EXIT, type Io, VERSION } from "../io.js";
import { runCheck } from "./check.js";

// paperfolk report: acta.json → acta.html. It re-runs the judge first and
// never renders a record that does not pass it. An intact record that says
// "do not deliver" is still a valid acta and exits 0.

export type ReportArgs = { readonly dir: string; readonly out: string | undefined };

export async function reportCommand(args: ReportArgs, io: Io): Promise<number> {
  const out = resolve(args.out ?? resolve(args.dir, "acta.html"));
  if (!out.endsWith(".html")) throw new UsageError(["--out tiene que ser un archivo .html"]);
  const { rehearsal, result } = await runCheck(args.dir);
  if (!result.ok) {
    throw new UsageError([
      `paperfolk report no genera un acta inválida: ${result.problemas.length} problema(s)`,
      ...result.problemas.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  const base = relative(dirname(out), resolve(args.dir)).split(sep).join("/");
  const page = renderActa({
    ensayo: rehearsal.ensayo,
    seal: result.seal,
    acta: result.acta,
    fichas: result.fichas,
    avisos: result.avisos,
    base,
    version: VERSION,
  });
  try {
    await writeAtomic(out, page);
  } catch (error) {
    throw new UsageError([`no se puede escribir ${out} (${codeOf(error)})`]);
  }
  io.out(`${relative(io.cwd, out) || out} · ${result.fichas.length} cliente(s)`);
  for (const f of result.fichas) io.out(`  ${f.ficha.id}: ${f.calculo.veredicto}`);
  return EXIT.ok;
}
