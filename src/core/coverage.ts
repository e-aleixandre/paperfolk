import type { EvaluatedSheet } from "./check.js";
import type { Problem } from "./issues.js";
import { runNotices } from "./notices.js";
import type { Capability, ProductMap, PromiseRecord } from "./schemas.js";

// paperfolk coverage: how much of the product several rehearsals tried and
// how much of it held, against map.yaml. Coverage and success are separate
// numbers on purpose: a capability that was tried and failed is covered (we
// know about it), never approved. Contradicting results stay visible as a
// conflict and the failure wins; the last green never overwrites it.

export type CapabilityState =
  "verified" | "failed" | "after_intervention" | "partial" | "untested" | "not_testable";

export type RehearsalRun = {
  /** How the rehearsal is named in the report (its folder, relative). */
  readonly name: string;
  readonly revision: string;
  readonly sheets: ReadonlyArray<EvaluatedSheet>;
  /** Path from coverage.html's folder to the rehearsal's report.html, when it is current. */
  readonly report: string | null;
  /** The integrity notices check gave this rehearsal. */
  readonly notices: ReadonlyArray<string>;
};

export type Attempt = {
  readonly rehearsal: string;
  readonly sheet: string;
  readonly promise: string;
  readonly state: PromiseRecord["state"];
  /** It only worked because support did it: a failure for coverage, as for the verdict. */
  readonly rescue: boolean;
};

export type CapabilityCoverage = {
  readonly capability: Capability;
  readonly state: CapabilityState;
  readonly attempts: ReadonlyArray<Attempt>;
  readonly conflict: boolean;
};

export type CoverageSummary = {
  readonly total: number;
  /** Capabilities that can be rehearsed: the denominator of every percentage. */
  readonly applicable: number;
  readonly covered: number;
  readonly byState: Readonly<Record<CapabilityState, number>>;
};

export type Coverage =
  | { readonly ok: false; readonly problems: ReadonlyArray<Problem> }
  | {
      readonly ok: true;
      readonly map: ProductMap;
      readonly rehearsals: ReadonlyArray<RehearsalRun>;
      readonly capabilities: ReadonlyArray<CapabilityCoverage>;
      readonly summary: CoverageSummary;
      readonly notices: ReadonlyArray<string>;
      readonly mapNotices: ReadonlyArray<string>;
    };

export const CAPABILITY_STATES: ReadonlyArray<CapabilityState> = [
  "verified",
  "after_intervention",
  "partial",
  "failed",
  "untested",
  "not_testable",
];

const COVERED: ReadonlySet<CapabilityState> = new Set([
  "verified",
  "after_intervention",
  "partial",
  "failed",
]);

const fails = (a: Attempt): boolean => a.state === "failed" || a.rescue;

function stateOf(capability: Capability, attempts: ReadonlyArray<Attempt>): CapabilityState {
  const tried = attempts.filter((a) => a.state !== "untested");
  if (tried.length === 0) return capability.testable ? "untested" : "not_testable";
  if (tried.some(fails)) return "failed";
  if (tried.some((a) => a.state === "after_intervention")) return "after_intervention";
  return tried.length < attempts.length ? "partial" : "verified";
}

function attemptsOf(runs: ReadonlyArray<RehearsalRun>, map: ProductMap, problems: Problem[]) {
  const known = new Set(map.capabilities.map((c) => c.id));
  const out = new Map<string, Attempt[]>();
  let unlinked = 0;
  for (const run of runs) {
    for (const s of run.sheets) {
      for (const { promise, record } of s.outcomes) {
        const id = promise.capability;
        if (id === undefined) {
          unlinked += 1;
        } else if (!known.has(id)) {
          problems.push({
            where: `${run.name} → ${s.sheet.id} → ${promise.id}`,
            message: `cites capability "${id}", which does not exist in map.yaml`,
          });
        } else {
          const rescue =
            record.state === "after_intervention" && record.intervention.type === "rescue";
          const attempt = { rehearsal: run.name, sheet: s.sheet.id, promise: promise.id };
          out.set(id, [...(out.get(id) ?? []), { ...attempt, state: record.state, rescue }]);
        }
      }
    }
  }
  return { byCapability: out, unlinked };
}

function noticesOf(
  map: ProductMap,
  runs: ReadonlyArray<RehearsalRun>,
  capabilities: ReadonlyArray<CapabilityCoverage>,
  unlinked: number,
): string[] {
  const out: string[] = [];
  const revisions = [...new Set(runs.map((r) => r.revision))];
  if (revisions.length > 1) {
    out.push(`the rehearsals are not of the same revision (${revisions.join(", ")})`);
  }
  const declared = map.revision;
  if (declared !== undefined && revisions.some((r) => r !== declared)) {
    out.push(`map.yaml is for ${declared} and some rehearsals are of another revision`);
  }
  for (const c of capabilities) {
    if (!c.capability.testable && c.state !== "not_testable") {
      out.push(`${c.capability.id} is listed as not testable but was rehearsed: review map.yaml`);
    }
    if (c.conflict) {
      out.push(
        `${c.capability.id}: some rehearsals verify it and others see it fail; counted as failed`,
      );
    }
  }
  if (unlinked > 0) {
    const one = unlinked === 1;
    out.push(
      `${unlinked} ${one ? "promise is" : "promises are"} not linked to the map (no capability:): ${one ? "it does" : "they do"} not count towards coverage`,
    );
  }
  return out;
}

export function computeCoverage(map: ProductMap, runs: ReadonlyArray<RehearsalRun>): Coverage {
  const problems: Problem[] = [];
  const { byCapability, unlinked } = attemptsOf(runs, map, problems);
  if (problems.length > 0) return { ok: false, problems };
  const capabilities = map.capabilities.map((capability) => {
    const attempts = byCapability.get(capability.id) ?? [];
    const conflict = attempts.some(fails) && attempts.some((a) => a.state === "verified");
    return { capability, state: stateOf(capability, attempts), attempts, conflict };
  });
  const count = (state: CapabilityState) => capabilities.filter((c) => c.state === state).length;
  const byState = Object.fromEntries(CAPABILITY_STATES.map((s) => [s, count(s)])) as Record<
    CapabilityState,
    number
  >;
  const summary: CoverageSummary = {
    total: capabilities.length,
    applicable: capabilities.length - byState.not_testable,
    covered: capabilities.filter((c) => COVERED.has(c.state)).length,
    byState,
  };
  const mapNotices = noticesOf(map, runs, capabilities, unlinked);
  const notices = [...runNotices(runs), ...mapNotices];
  return { ok: true, map, rehearsals: runs, capabilities, summary, notices, mapNotices };
}

/**
 * Share of the testable capabilities, rounded down so 99.6 % covered never
 * reads as 100 %. Bad news is never hidden: one failure in 101 is 1 %, not 0 %.
 */
export function percent(n: number, summary: CoverageSummary, bad = false): number {
  if (summary.applicable === 0) return 0;
  const down = Math.floor((100 * n) / summary.applicable);
  return bad && n > 0 ? Math.max(down, 1) : down;
}

/** What is still open, critical first: never tried, then failed. */
export function gaps(capabilities: ReadonlyArray<CapabilityCoverage>): CapabilityCoverage[] {
  const open = capabilities.filter((c) => c.state === "untested" || c.state === "failed");
  const rank = (c: CapabilityCoverage) =>
    (c.capability.critical ? 0 : 2) + (c.state === "untested" ? 0 : 1);
  return [...open].sort((a, b) => rank(a) - rank(b));
}
