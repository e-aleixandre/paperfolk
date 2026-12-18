import type { EvaluatedSheet } from "../../src/core/check.js";
import type { PromiseRecord, SheetPromise } from "../../src/core/schemas.js";
import { computeVerdict, type Outcome } from "../../src/core/verdict.js";
import { sheet } from "./base.js";

// Evaluated sheets built directly, for the parts of the core that only read
// the judge's output (priorities, coverage).

const screenshot = { type: "screenshot", path: "screenshots/ok.png" } as const;

// Omit over each member of the union, so every state keeps its own fields.
type WithoutId = PromiseRecord extends infer P
  ? P extends unknown
    ? Omit<P, "id">
    : never
  : never;

export const verified: WithoutId = {
  state: "verified",
  evidence: [screenshot],
};
export const fails = (blockedBy: "product" | "offer" | "delivery"): WithoutId => ({
  state: "failed",
  blocked_by: blockedBy,
  evidence: [screenshot],
});
export const untested: WithoutId = { state: "untested", reason: "no channel" };
export const rescue: WithoutId = {
  state: "after_intervention",
  intervention: { type: "rescue", description: "support", blocked_by: "offer" },
  evidence: [screenshot],
};
export const configured: WithoutId = {
  state: "after_intervention",
  intervention: { type: "delivery_setup", description: "Fill in the phone number" },
  evidence: [screenshot],
};

export type Line = {
  readonly id: string;
  readonly critical?: boolean;
  readonly capability?: string;
  readonly record: WithoutId;
};

export function evaluated(
  id: string,
  lines: ReadonlyArray<Line>,
  conditions: ReadonlyArray<string> = [],
): EvaluatedSheet {
  const outcomes: Outcome[] = lines.map((l) => {
    const promise: SheetPromise = {
      id: l.id,
      text: `Promise ${l.id}`,
      critical: l.critical ?? true,
      ...(l.capability === undefined ? {} : { capability: l.capability }),
    };
    return { promise, record: { ...l.record, id: l.id } as PromiseRecord };
  });
  return {
    sheet: { ...sheet, id, promises: outcomes.map((r) => r.promise) },
    report: {
      id,
      summary: "r",
      promises: outcomes.map((r) => r.record),
      delivery_conditions: [...conditions],
      fix: { product: [], offer: [], delivery: [] },
    },
    outcomes,
    computed: computeVerdict(outcomes, conditions),
  };
}
