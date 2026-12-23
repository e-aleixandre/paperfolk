import type { EvidenceProbe } from "./check.js";
import { codeProblem, imageProblem, parseCodeRef, repoFor, type Source } from "./evidence.js";
import type { Problem } from "./issues.js";
import type { Evidence, Finding, Rehearsal, Report } from "./schemas.js";

// Where each finding comes from: the change, or the version that is live. The
// evidence must be of the live version, so whatever the record already uses to
// show the rehearsed one, or code from a checkout of something else, is not.

type Baseline = NonNullable<Rehearsal["baseline"]>;
const liveSource = (checkouts: Baseline): Source => ({ side: "baseline", checkouts });

const shots = (list: ReadonlyArray<Evidence>): string[] =>
  list.flatMap((e) => (e.type === "screenshot" ? [e.path] : []));

export function originProblems(
  report: Report,
  baseline: Baseline | undefined,
  probe: EvidenceProbe,
): Problem[] {
  const records = report.sheets.flatMap((sheet) => sheet.promises);
  const rehearsed = new Set([
    ...records.flatMap((record) => (record.state === "untested" ? [] : shots(record.evidence))),
    ...report.findings.flatMap((finding) => shots(finding.evidence)),
  ]);
  return report.findings.flatMap(({ id, origin }): Problem[] => {
    if (origin === undefined) return [];
    const where = `report.json → findings[${id}].origin`;
    // Nothing would show it, so it is a mistake, not a detail to drop in silence.
    if (baseline === undefined) {
      const message =
        "needs a baseline in rehearsal.yaml, which is declared before sealing: without one, remove this origin";
      return [{ where, message }];
    }
    if (origin.type === "unknown") return [];
    return origin.evidence.flatMap((e, index) => {
      const message =
        e.type === "code"
          ? codeProblem(e.ref, liveSource(baseline), probe)
          : rehearsed.has(e.path)
            ? `${e.path} is also evidence of the rehearsed version in this report: cite a screenshot of the live version`
            : imageProblem(e.path, probe);
      return message === null ? [] : [{ where: `${where}.evidence[${index}]`, message }];
    });
  });
}

export type Settled = { readonly findings: Finding[]; readonly doubts: ReadonlyArray<string> };

/**
 * The findings as they can be compared: an origin backed only by code from a
 * checkout known not to be the live version was not checked, whatever it says.
 */
export function settleOrigins(
  findings: ReadonlyArray<Finding>,
  baseline: Baseline,
  doubtful: ReadonlyMap<string, string>,
): Settled {
  const doubts = new Set<string>();
  const settled = findings.map((finding): Finding => {
    const { origin } = finding;
    if (origin === undefined || origin.type === "unknown") return finding;
    const why = origin.evidence.map((e) => {
      if (e.type === "screenshot") return undefined;
      const target = repoFor(liveSource(baseline), parseCodeRef(e.ref).file);
      return typeof target === "string" ? target : doubtful.get(target.repo);
    });
    const known = why.filter((doubt) => doubt !== undefined);
    if (known.length < why.length) return finding;
    for (const doubt of known) doubts.add(doubt);
    const reason = `Backed only by code, and ${[...new Set(known)].join("; ")}.`;
    return { ...finding, origin: { type: "unknown", reason } };
  });
  return { findings: settled, doubts: [...doubts] };
}
