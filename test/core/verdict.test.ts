import { describe, expect, it } from "vitest";
import { computeVerdict, exitFor, type Outcome } from "../../src/core/verdict.js";

const promise = (id: string, critical = true) => ({ id, text: `Promise ${id}`, critical });
const ev = [{ type: "screenshot" as const, path: "screenshots/x.png" }];

const verified = (id: string, critical = true): Outcome => ({
  promise: promise(id, critical),
  record: { id, state: "verified", evidence: ev },
});
const failed = (
  id: string,
  blockedBy: "product" | "offer" | "delivery",
  critical = true,
): Outcome => ({
  promise: promise(id, critical),
  record: { id, state: "failed", blocked_by: blockedBy, evidence: ev },
});
const untested = (id: string, critical = true): Outcome => ({
  promise: promise(id, critical),
  record: { id, state: "untested", reason: "no channel" },
});
const configured = (id: string, critical = true): Outcome => ({
  promise: promise(id, critical),
  record: {
    id,
    state: "after_intervention",
    intervention: { type: "delivery_setup", description: "Fill in the phone number" },
    evidence: ev,
  },
});
const rescued = (id: string, critical = true): Outcome => ({
  promise: promise(id, critical),
  record: {
    id,
    state: "after_intervention",
    intervention: {
      type: "rescue",
      description: "Support created the floor plan",
      blocked_by: "product",
    },
    evidence: ev,
  },
});

describe("computeVerdict", () => {
  it("ships only when every critical promise is verified with no condition", () => {
    const result = computeVerdict([verified("a"), verified("b")], []);
    expect(result).toEqual({
      verdict: "ship",
      reasons: [],
      blockers: [],
      insufficient: [],
      conditions: [],
    });
  });

  it("does not ship when a critical promise failed on product or offer", () => {
    expect(computeVerdict([failed("a", "product")], []).verdict).toBe("do_not_ship");
    const offer = computeVerdict([verified("x"), failed("a", "offer")], []);
    expect(offer.verdict).toBe("do_not_ship");
    expect(offer.reasons).toEqual(['"Promise a" (a) failed: offer blocker']);
  });

  it("has insufficient evidence when a critical promise was not tested (MenuDeck C3)", () => {
    const result = computeVerdict([verified("margin"), untested("variance")], ["guide"]);
    expect(result.verdict).toBe("insufficient_evidence");
    expect(result.reasons).toEqual(['"Promise variance" (variance) was not tested: no channel']);
    expect(result.conditions).toEqual(["guide"]);
  });

  it("has insufficient evidence when a critical promise failed on delivery and no remedy was proven", () => {
    const result = computeVerdict([failed("a", "delivery")], []);
    expect(result.verdict).toBe("insufficient_evidence");
    expect(result.reasons[0]).toContain("remedy was not tried");
  });

  it("ships with help when the only fix is a proven delivery setup (TableGrid C3)", () => {
    const result = computeVerdict(
      [configured("group-9"), verified("gdpr"), untested("notifications", false)],
      [],
    );
    expect(result).toEqual({
      verdict: "ship_with_help",
      reasons: [],
      blockers: [],
      insufficient: [],
      conditions: ["Fill in the phone number"],
    });
  });

  it("ships with help when the report states delivery conditions", () => {
    expect(computeVerdict([verified("a")], ["3-step guide"]).verdict).toBe("ship_with_help");
  });

  it("keeps the original blocker when a critical promise only worked after a rescue (TableGrid C1)", () => {
    const result = computeVerdict([rescued("floor-plan"), verified("schedule")], []);
    expect(result.verdict).toBe("do_not_ship");
    expect(result.reasons[0]).toContain("only worked after a rescue; the product blocker remains");
  });

  it("lets a proven blocker win over missing proof and lists blockers first", () => {
    const result = computeVerdict([untested("a"), failed("b", "product")], []);
    expect(result.verdict).toBe("do_not_ship");
    expect(result.reasons).toHaveLength(2);
    expect(result.reasons[0]).toContain("(b)");
    expect(result.blockers).toEqual([result.reasons[0]]);
    expect(result.insufficient).toEqual([result.reasons[1]]);
  });

  it("ignores non-critical failures, rescues and gaps, but keeps their delivery setups", () => {
    const result = computeVerdict(
      [
        verified("a"),
        failed("b", "product", false),
        failed("c", "delivery", false),
        rescued("d", false),
        untested("e", false),
        configured("f", false),
      ],
      [],
    );
    expect(result).toEqual({
      verdict: "ship_with_help",
      reasons: [],
      blockers: [],
      insufficient: [],
      conditions: ["Fill in the phone number"],
    });
  });
});

describe("exitFor", () => {
  it("is 1 with any do_not_ship, 3 with any insufficient_evidence, else 0", () => {
    expect(exitFor(["ship", "do_not_ship", "insufficient_evidence"])).toBe(1);
    expect(exitFor(["ship_with_help", "insufficient_evidence"])).toBe(3);
    expect(exitFor(["ship", "ship_with_help"])).toBe(0);
  });
});
