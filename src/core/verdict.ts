import type { PromiseRecord, SheetPromise, Verdict } from "./schemas.js";

// The verdict is computed, never written: in both real rehearsals the
// written verdicts drifted (too soft in MenuDeck, three "do not ship" in
// TableGrid where one only needed a phone number filled in). Order of the
// rules: a proven product/offer blocker wins, then anything critical that has
// no proof, then delivery conditions, and only then a clean ship.

export type Outcome = { readonly promise: SheetPromise; readonly record: PromiseRecord };

/** A promise by its id, with its sheet when the id does not already say it. */
export const promiseLabel = (sheet: string, id: string): string =>
  id.startsWith(`${sheet}.`) ? id : `${sheet} · ${id}`;

export type ComputedVerdict = {
  readonly verdict: Verdict;
  /** Why it is not a plain ship: blockers first, then missing proof. */
  readonly reasons: ReadonlyArray<string>;
  /** The reasons for "do_not_ship", alone. */
  readonly blockers: ReadonlyArray<string>;
  /** The reasons for "insufficient_evidence", alone. */
  readonly insufficient: ReadonlyArray<string>;
  /** What must be done at delivery for it to hold. */
  readonly conditions: ReadonlyArray<string>;
};

type Tally = { blockers: string[]; insufficient: string[]; conditions: string[] };

function note(outcome: Outcome, into: Tally): void {
  const { promise, record } = outcome;
  const label = `"${promise.text}" (${promise.id})`;
  switch (record.state) {
    case "verified":
      return;
    case "failed":
      if (!promise.critical) return;
      if (record.blocked_by === "delivery") {
        into.insufficient.push(
          `${label} failed because of the delivery and the remedy was not tried in the rehearsal`,
        );
      } else {
        into.blockers.push(`${label} failed: ${record.blocked_by} blocker`);
      }
      return;
    case "after_intervention":
      if (record.intervention.type === "delivery_setup") {
        into.conditions.push(record.intervention.description);
      } else if (promise.critical) {
        into.blockers.push(
          `${label} only worked after a rescue; the ${record.intervention.blocked_by} blocker remains`,
        );
      }
      return;
    case "untested":
      if (promise.critical) into.insufficient.push(`${label} was not tested: ${record.reason}`);
      return;
  }
}

export function computeVerdict(
  outcomes: ReadonlyArray<Outcome>,
  deliveryConditions: ReadonlyArray<string>,
): ComputedVerdict {
  const tally: Tally = { blockers: [], insufficient: [], conditions: [] };
  for (const outcome of outcomes) note(outcome, tally);
  const conditions = [...tally.conditions, ...deliveryConditions];
  const { blockers, insufficient } = tally;
  const base = { reasons: [...blockers, ...insufficient], blockers, insufficient, conditions };
  if (blockers.length > 0) return { verdict: "do_not_ship", ...base };
  if (insufficient.length > 0) return { verdict: "insufficient_evidence", ...base };
  if (conditions.length > 0) return { verdict: "ship_with_help", ...base };
  return { verdict: "ship", ...base };
}

/** Exit code of `check` for an intact record: the worst verdict decides. */
export function exitFor(verdicts: ReadonlyArray<Verdict>): 0 | 1 | 3 {
  if (verdicts.includes("do_not_ship")) return 1;
  if (verdicts.includes("insufficient_evidence")) return 3;
  return 0;
}
