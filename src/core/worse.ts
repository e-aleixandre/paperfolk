import type { EvaluatedSheet } from "./check.js";
import { blockerOf } from "./coherence.js";
import { quoted } from "./html.js";
import type { Settled } from "./origin.js";
import type { Finding } from "./schemas.js";
import { type Outcome, promiseLabel } from "./verdict.js";

// "Does this change make anything worse?", for a rehearsal with a baseline.
// Computed, never written, like the verdict, and independent of it. Whatever
// was not compared with the live version, or a critical promise nobody tested,
// makes the answer "We don't know": only a complete comparison can say "No".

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
  /** Failed or rescued promises with no blocker finding of the same kind. */
  readonly unexplained: ReadonlyArray<string>;
  readonly untested_critical: ReadonlyArray<string>;
};

function promisesWhere(
  sheets: ReadonlyArray<EvaluatedSheet>,
  test: (outcome: Outcome, sheet: string) => boolean,
): string[] {
  return sheets.flatMap(({ sheet, outcomes }) =>
    outcomes
      .filter((outcome) => test(outcome, sheet.id))
      .map(({ promise }) => promiseLabel(sheet.id, promise.id)),
  );
}

/** Whether a finding is what stopped this promise: a blocker of the same kind. */
export const explains = (f: Finding, sheet: string, { promise, record }: Outcome): boolean =>
  f.severity === "blocker" &&
  f.sheet === sheet &&
  f.promise === promise.id &&
  f.area === blockerOf(record);

const wentWrong = ({ record }: Outcome): boolean =>
  record.state === "failed" ||
  (record.state === "after_intervention" && record.intervention.type === "rescue");

function yes(found: number, blockers: number): string {
  if (found === 1) {
    return `Yes: 1 new finding, and it blocks ${blockers === 1 ? "a" : "no"} promise`;
  }
  const blocking =
    blockers === 0 ? "none blocks" : blockers === 1 ? "1 blocks" : `${blockers} block`;
  return `Yes: ${found} new findings, and ${blocking} a promise`;
}

const MAX_NAMED = 3;

function named(list: ReadonlyArray<string>): string {
  const more = list.length - MAX_NAMED;
  return `${list.slice(0, MAX_NAMED).join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

const were = (n: number, one: string): string => `${n} ${one}${n === 1 ? " was" : "s were"}`;

function gapsIn(gaps: Pick<Worse, "unchecked" | "unexplained" | "untested_critical">): string[] {
  const { unchecked, unexplained, untested_critical: untested } = gaps;
  return [
    ...(unchecked.length === 0
      ? []
      : [`${were(unchecked.length, "finding")} not checked against the live version.`]),
    ...(unexplained.length === 0
      ? []
      : [`No blocker finding explains what went wrong in ${named(unexplained)}.`]),
    ...(untested.length === 0
      ? []
      : [`${were(untested.length, "critical promise")} not tested: ${named(untested)}.`]),
  ];
}

export function computeWorse(
  baseline: string,
  sheets: ReadonlyArray<EvaluatedSheet>,
  { findings, doubts }: Settled,
): Worse {
  const of = (origin: Origin) => findings.filter((f) => originOf(f) === origin);
  const ids = (list: ReadonlyArray<Finding>) => list.map((f) => f.id);
  const added = of("new");
  const rest = {
    baseline,
    new: ids(added),
    new_blockers: ids(added.filter((f) => f.severity === "blocker")),
    unchecked: ids(of("unknown")),
    unexplained: promisesWhere(
      sheets,
      (outcome, sheet) => wentWrong(outcome) && !findings.some((f) => explains(f, sheet, outcome)),
    ),
    untested_critical: promisesWhere(
      sheets,
      ({ promise, record }) => promise.critical && record.state === "untested",
    ),
  };
  const gaps = gapsIn(rest);
  if (doubts.length > 0) gaps.splice(1, 0, `Code evidence does not count: ${named(doubts)}.`);
  if (added.length > 0) {
    const headline = yes(added.length, rest.new_blockers.length);
    // "Fix first" shows blockers; new frictions alone sit inside a folded list.
    const titles = added.map((f) => quoted(f.title));
    const names = rest.new_blockers.length === 0 ? [`New: ${named(titles)}.`] : [];
    return { answer: "yes", headline, details: [...names, ...gaps], ...rest };
  }
  if (gaps.length > 0) {
    return { answer: "unknown", headline: "We don't know", details: gaps, ...rest };
  }
  const untested = promisesWhere(sheets, ({ record }) => record.state === "untested").length;
  const details = [
    findings.length === 0
      ? "The rehearsal confirmed no findings."
      : `${findings.length === 1 ? "The only finding was" : `All ${findings.length} findings were`} already in the live version.`,
    ...(untested === 0 ? [] : [`${were(untested, "promise")} not tested.`]),
  ];
  return { answer: "no", headline: "No, as far as the rehearsal went", details, ...rest };
}
