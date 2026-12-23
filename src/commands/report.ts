import { dirname, relative, resolve, sep } from "node:path";
import { formatProblem } from "../core/issues.js";
import { renderReport } from "../core/report-html.js";
import { codeOf, UsageError, writeAtomic } from "../fsx.js";
import { embeddingProbe } from "../images.js";
import { EXIT, type Io, VERSION } from "../io.js";
import { runCheck } from "./check.js";

// paperfolk report: report.json → report.html. It re-runs the judge first and
// never renders a report that does not pass it. An intact report that says
// "do not ship" is still a valid report and exits 0.

export type ReportArgs = {
  readonly dir: string;
  readonly out: string | undefined;
  readonly embed: boolean;
};

export async function reportCommand(args: ReportArgs, io: Io): Promise<number> {
  const out = resolve(args.out ?? resolve(args.dir, "report.html"));
  if (!out.endsWith(".html")) throw new UsageError(["--out must be an .html file"]);
  const embedded = args.embed ? embeddingProbe(args.dir) : undefined;
  const { loaded, result } = await runCheck(args.dir, embedded?.image);
  if (!result.ok) {
    throw new UsageError([
      `paperfolk report will not render an invalid report: ${result.problems.length} problem(s)`,
      ...result.problems.map((p) => `  ${formatProblem(p)}`),
    ]);
  }
  const base = relative(dirname(out), resolve(args.dir)).split(sep).join("/");
  const page = renderReport({
    rehearsal: loaded.rehearsal,
    seal: result.seal,
    report: result.report,
    sheets: result.sheets,
    notices: result.notices,
    worse: result.worse,
    base,
    ...(embedded && { images: embedded.images }),
    version: VERSION,
  });
  try {
    await writeAtomic(out, page);
  } catch (error) {
    throw new UsageError([`cannot write ${out} (${codeOf(error)})`]);
  }
  io.out(`${relative(io.cwd, out) || out} · ${result.sheets.length} customer(s)`);
  for (const s of result.sheets) io.out(`  ${s.sheet.id}: ${s.computed.verdict}`);
  return EXIT.ok;
}
