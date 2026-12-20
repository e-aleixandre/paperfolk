import type { EvaluatedSheet } from "./check.js";
import type { CapabilityCoverage, CapabilityState, Coverage } from "./coverage.js";
import { conciseNote, runNotices } from "./notices.js";
import type { Verdict } from "./schemas.js";
import type { Outcome } from "./verdict.js";

// paperfolk compare: what moved between two runs of the same product. It only
// reads what check and coverage already decided, so it adds no judgement of
// its own: a rank per state, and the direction the rank went.

export type Side = {
  readonly name: string;
  readonly revision: string;
  readonly runs?: ReadonlyArray<{ name: string; report: string | null }>;
};

export type RehearsalSide = Side & {
  readonly report?: string | null;
  readonly notices: ReadonlyArray<string>;
  readonly product: string;
  readonly sheets: ReadonlyArray<EvaluatedSheet>;
};

export type CoverageSide = Side & { readonly coverage: Extract<Coverage, { ok: true }> };

export type Notices = ReadonlyArray<string>;

export type PromiseLevel = "verified" | "after_intervention" | "rescued" | "failed" | "untested";

export type PromiseTrend =
  "fixed" | "regressed" | "still_failing" | "still_passing" | "added" | "removed" | "other";

export type SheetTrend = "improved" | "regressed" | "same" | "added" | "removed";

export type PromiseChange = {
  readonly id: string;
  readonly text: string;
  readonly critical: boolean;
  readonly before: PromiseLevel | null;
  readonly after: PromiseLevel | null;
  readonly trend: PromiseTrend;
};

export type SheetChange = {
  readonly id: string;
  readonly customer: string;
  readonly before: Verdict | null;
  readonly after: Verdict | null;
  readonly trend: SheetTrend;
  readonly promises: ReadonlyArray<PromiseChange>;
};

export type CapabilityTrend =
  | "fixed"
  | "regressed"
  | "carried_over"
  | "newly_covered"
  | "still_failing"
  | "still_passing"
  | "unchanged"
  | "untested";

export type CapabilityChange = {
  readonly capability: CapabilityCoverage["capability"];
  readonly before: CapabilityState;
  readonly after: CapabilityState;
  readonly trend: CapabilityTrend;
};

export type RehearsalComparison = {
  readonly kind: "rehearsal";
  readonly product: string;
  readonly before: Side;
  readonly after: Side;
  readonly sheets: ReadonlyArray<SheetChange>;
  readonly promise_counts: Readonly<Record<PromiseTrend, number>>;
  readonly sheet_counts: Readonly<Record<SheetTrend, number>>;
  readonly regressions: number;
  readonly notices: Notices;
};

export type CoverageComparison = {
  readonly kind: "coverage";
  readonly product: string;
  readonly before: Side;
  readonly after: Side;
  readonly capabilities: ReadonlyArray<CapabilityChange>;
  readonly capability_counts: Readonly<Record<CapabilityTrend, number>>;
  readonly regressions: number;
  readonly notices: Notices;
};

export const PROMISE_TRENDS: ReadonlyArray<PromiseTrend> = [
  "regressed",
  "fixed",
  "still_failing",
  "still_passing",
  "added",
  "removed",
  "other",
];
export const SHEET_TRENDS: ReadonlyArray<SheetTrend> = [
  "regressed",
  "improved",
  "same",
  "added",
  "removed",
];
export const CAPABILITY_TRENDS: ReadonlyArray<CapabilityTrend> = [
  "regressed",
  "fixed",
  "newly_covered",
  "carried_over",
  "still_failing",
  "still_passing",
  "unchanged",
  "untested",
];

// A known failure is worse than not knowing; not knowing is worse than a
// ship that needs help.
const VERDICT_RANK: Readonly<Record<Verdict, number>> = {
  do_not_ship: 0,
  insufficient_evidence: 1,
  ship_with_help: 2,
  ship: 3,
};

const LEVEL_RANK: Readonly<Record<Exclude<PromiseLevel, "untested">, number>> = {
  failed: 0,
  rescued: 0,
  after_intervention: 1,
  verified: 2,
};

const STATE_RANK: Readonly<Record<CapabilityState, number>> = {
  failed: 0,
  after_intervention: 1,
  partial: 2,
  verified: 3,
  untested: -1,
  not_testable: -1,
};

function levelOf({ record }: Outcome): PromiseLevel {
  if (record.state !== "after_intervention") return record.state;
  return record.intervention.type === "rescue" ? "rescued" : "after_intervention";
}

function promiseTrend(before: PromiseLevel | null, after: PromiseLevel | null): PromiseTrend {
  if (before === null) return "added";
  if (after === null) return "removed";
  if (before === "untested" || after === "untested") return "other";
  const [b, a] = [LEVEL_RANK[before], LEVEL_RANK[after]];
  if (a > b) return "fixed";
  if (a < b) return "regressed";
  return a === 0 ? "still_failing" : "still_passing";
}

const levelAt = (outcome: Outcome | undefined): PromiseLevel | null =>
  outcome === undefined ? null : levelOf(outcome);

const outcomesOf = (sheet: EvaluatedSheet | undefined): Map<string, Outcome> =>
  new Map((sheet?.outcomes ?? []).map((o) => [o.promise.id, o] as const));

function promiseChanges(
  before: EvaluatedSheet | undefined,
  after: EvaluatedSheet | undefined,
): PromiseChange[] {
  const [was, is] = [outcomesOf(before), outcomesOf(after)];
  return [...new Map([...was, ...is])].map(([id, latest]) => {
    const [b, a] = [levelAt(was.get(id)), levelAt(is.get(id))];
    const { text, critical } = latest.promise;
    return { id, text, critical, before: b, after: a, trend: promiseTrend(b, a) };
  });
}

/** Why two rehearsals cannot be compared, or null when they are of the same product. */
export function productMismatch(before: RehearsalSide, after: RehearsalSide): string | null {
  return before.product === after.product
    ? null
    : `${before.name} is of "${before.product}" and ${after.name} of "${after.product}": a comparison needs the same product`;
}

/** Integrity notices of both runs; one both runs share is said once. */
export function mergeNotices(before: Notices, after: Notices): Notices {
  before = [...new Set(before.map(conciseNote))];
  after = [...new Set(after.map(conciseNote))];
  const shared = before.filter((n) => after.includes(n));
  const only = (list: Notices, label: string) =>
    list.filter((n) => !shared.includes(n)).map((n) => `${label}: ${n}`);
  return [
    ...shared.map((n) => `both runs: ${n}`),
    ...only(before, "before"),
    ...only(after, "after"),
  ];
}

function sheetTrend(before: Verdict | null, after: Verdict | null): SheetTrend {
  if (before === null) return "added";
  if (after === null) return "removed";
  const [b, a] = [VERDICT_RANK[before], VERDICT_RANK[after]];
  return a === b ? "same" : a > b ? "improved" : "regressed";
}

function tally<K extends string>(keys: ReadonlyArray<K>, seen: ReadonlyArray<K>) {
  return Object.fromEntries(keys.map((k) => [k, seen.filter((s) => s === k).length])) as Record<
    K,
    number
  >;
}

function rehearsalSummary({ name, revision, report }: RehearsalSide): Side {
  return report ? { name, revision, runs: [{ name, report }] } : { name, revision };
}

export function compareRehearsals(
  before: RehearsalSide,
  after: RehearsalSide,
): RehearsalComparison {
  const byId = (side: RehearsalSide) => new Map(side.sheets.map((s) => [s.sheet.id, s] as const));
  const [was, is] = [byId(before), byId(after)];
  const sheets = [...new Map([...was, ...is])].map(([id, latest]): SheetChange => {
    const [b, a] = [was.get(id), is.get(id)];
    const [from, to] = [b?.computed.verdict ?? null, a?.computed.verdict ?? null];
    return {
      id,
      customer: latest.sheet.customer,
      before: from,
      after: to,
      trend: sheetTrend(from, to),
      promises: promiseChanges(b, a),
    };
  });
  const promises = sheets.flatMap((s) => s.promises);
  const promiseCounts = tally(
    PROMISE_TRENDS,
    promises.map((p) => p.trend),
  );
  const sheetCounts = tally(
    SHEET_TRENDS,
    sheets.map((s) => s.trend),
  );
  return {
    kind: "rehearsal",
    product: after.product,
    before: rehearsalSummary(before),
    after: rehearsalSummary(after),
    sheets,
    promise_counts: promiseCounts,
    sheet_counts: sheetCounts,
    regressions: promiseCounts.regressed + sheetCounts.regressed,
    notices: mergeNotices(before.notices, after.notices),
  };
}

// Losing a verified critical capability counts as a regression even when the
// later run simply did not try it: the launch no longer has that proof.
function capabilityTrend(
  before: CapabilityState,
  after: CapabilityState,
  critical: boolean,
): CapabilityTrend {
  const [b, a] = [STATE_RANK[before], STATE_RANK[after]];
  if (a < 0) return before === "verified" && critical ? "regressed" : "untested";
  if (b < 0) return "newly_covered";
  if (a > b) return "fixed";
  if (a < b) return "regressed";
  if (after === "failed") return "still_failing";
  return after === "verified" ? "still_passing" : "unchanged";
}

function coverageSummary({ name, revision, coverage }: CoverageSide): Side {
  const runs = coverage.rehearsals.map(({ name, report }) => ({ name, report }));
  return { name, revision, runs };
}

export function compareCoverage(before: CoverageSide, after: CoverageSide): CoverageComparison {
  const shared = new Set(before.coverage.rehearsals.map((r) => r.name));
  const was = new Map(before.coverage.capabilities.map((c) => [c.capability.id, c.state]));
  const capabilities = after.coverage.capabilities.map((c): CapabilityChange => {
    const prior = was.get(c.capability.id) ?? "untested";
    // An untested promise contributes no fresh evidence, even in a new run.
    const tried = c.attempts.filter((a) => a.state !== "untested");
    // Shared proof cannot hide a downgrade or turn an omitted failure into a fix.
    const carried =
      STATE_RANK[c.state] >= STATE_RANK[prior] &&
      tried.length > 0 &&
      tried.every((a) => shared.has(a.rehearsal));
    return {
      capability: c.capability,
      before: prior,
      after: c.state,
      trend: carried ? "carried_over" : capabilityTrend(prior, c.state, c.capability.critical),
    };
  });
  const counts = tally(
    CAPABILITY_TRENDS,
    capabilities.map((c) => c.trend),
  );
  return {
    kind: "coverage",
    product: after.coverage.map.product,
    before: coverageSummary(before),
    after: coverageSummary(after),
    capabilities,
    capability_counts: counts,
    regressions: counts.regressed,
    notices: [
      ...runNotices([...before.coverage.rehearsals, ...after.coverage.rehearsals]),
      ...mergeNotices(before.coverage.mapNotices, after.coverage.mapNotices),
    ],
  };
}
