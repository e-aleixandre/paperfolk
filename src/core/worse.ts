import type { EvaluatedSheet } from "./check.js";
import type { Finding } from "./schemas.js";
import { promiseLabel } from "./verdict.js";

// "Does this change make anything worse?", for a rehearsal with a baseline.
// Computed, never written, like the verdict, and independent of it. Whatever
// was not compared with the live version makes the answer "We don't know":
// only a complete comparison can say "No".

export const WORSE_QUESTION = "Does this change make anything worse?";

export type Origin = NonNullable<Finding["origin"]>["type"];
export const originOf = (finding: Finding): Origin => finding.origin?.type ?? "unknown";

export type Worse = {
  readonly answer: "yes" | "no" | "unknown";
  /** The live revision everything was compared with. */
  readonly baseline: string;
  readonly headline: string;
  readonly details: ReadonlyArray<string>;
  /** Finding ids. */
  readonly new: ReadonlyArray<string>;
  readonly new_blockers: ReadonlyArray<string>;
  readonly unchecked: ReadonlyArray<string>;
  /** Failed or rescued promises that no blocker finding explains. */
  readonly unexplained: ReadonlyArray<string>;
};

function unexplained(sheets: ReadonlyArray<EvaluatedSheet>, findings: ReadonlyArray<Finding>) {
  return sheets.flatMap(({ sheet, outcomes }) =>
    outcomes
      .filter(
        ({ promise, record }) =>
          (record.state === "failed" ||
            (record.state === "after_intervention" && record.intervention.type === "rescue")) &&
          !findings.some(
            (f) => f.severity === "blocker" && f.sheet === sheet.id && f.promise === promise.id,
          ),
      )
      .map(({ promise }) => promiseLabel(sheet.id, promise.id)),
  );
}

function yes(found: number, blockers: number): string {
  if (found === 1) {
    return `Yes: 1 new finding, and it blocks ${blockers === 1 ? "a" : "no"} promise`;
  }
  const blocking =
    blockers === 0 ? "none blocks" : blockers === 1 ? "1 blocks" : `${blockers} block`;
  return `Yes: ${found} new findings, and ${blocking} a promise`;
}

const MAX_NAMED = 3;

function missing(unchecked: number, promises: ReadonlyArray<string>): string[] {
  const more = promises.length - MAX_NAMED;
  const named = `${promises.slice(0, MAX_NAMED).join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
  return [
    ...(unchecked === 0
      ? []
      : [
          `${unchecked} ${unchecked === 1 ? "finding was" : "findings were"} not checked against the live version.`,
        ]),
    ...(promises.length === 0 ? [] : [`No blocker finding explains what went wrong in ${named}.`]),
  ];
}

export function computeWorse(
  baseline: string,
  sheets: ReadonlyArray<EvaluatedSheet>,
  findings: ReadonlyArray<Finding>,
): Worse {
  const of = (origin: Origin) => findings.filter((f) => originOf(f) === origin);
  const ids = (list: ReadonlyArray<Finding>) => list.map((f) => f.id);
  const added = of("new");
  const rest = {
    baseline,
    new: ids(added),
    new_blockers: ids(added.filter((f) => f.severity === "blocker")),
    unchecked: ids(of("unknown")),
    unexplained: unexplained(sheets, findings),
  };
  const gaps = missing(rest.unchecked.length, rest.unexplained);
  if (added.length > 0) {
    const headline = yes(added.length, rest.new_blockers.length);
    return { answer: "yes", headline, details: gaps, ...rest };
  }
  if (gaps.length > 0) {
    return { answer: "unknown", headline: "We don't know", details: gaps, ...rest };
  }
  const untested = sheets
    .flatMap((s) => s.outcomes)
    .filter((o) => o.record.state === "untested").length;
  const details = [
    findings.length === 0
      ? "The rehearsal confirmed no findings."
      : `${findings.length === 1 ? "The only finding was" : `All ${findings.length} findings were`} already in the live version.`,
    ...(untested === 0
      ? []
      : [`${untested} ${untested === 1 ? "promise was" : "promises were"} not tested.`]),
  ];
  return { answer: "no", headline: "No, as far as the rehearsal went", details, ...rest };
}
