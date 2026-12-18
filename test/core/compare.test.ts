import { describe, expect, it } from "vitest";
import {
  type CoverageSide,
  compareCoverage,
  compareRehearsals,
  mergeNotices,
  productMismatch,
  type RehearsalSide,
} from "../../src/core/compare.js";
import { renderCompare } from "../../src/core/compare-html.js";
import { computeCoverage, type RehearsalRun } from "../../src/core/coverage.js";
import type { ProductMap } from "../../src/core/schemas.js";
import { configured, evaluated, fails, rescue, untested, verified } from "./evaluated.js";

const rehearsal = (name: string, sheets: RehearsalSide["sheets"]): RehearsalSide => ({
  name,
  product: "CellarList",
  notices: name === "a" ? ["shared", "only before"] : ["shared"],
  revision: name === "a" ? "main@1" : "main@2",
  sheets,
});

const before = rehearsal("a", [
  evaluated("C1", [
    { id: "p.fix", record: fails("product"), critical: false },
    { id: "p.break", record: verified },
    { id: "p.stuck", record: fails("offer"), critical: false },
    { id: "p.ok", record: verified },
    { id: "p.gone", record: verified },
    { id: "p.rescued", record: rescue, critical: false },
    { id: "p.help", record: configured, critical: false },
    { id: "p.test", record: untested },
    { id: "p.idle", record: untested },
  ]),
  evaluated("C2", [{ id: "q", record: verified }]),
  evaluated("C3", [{ id: "r", record: verified }]),
]);
const after = rehearsal("b", [
  evaluated("C1", [
    { id: "p.fix", record: verified },
    { id: "p.break", record: fails("product") },
    { id: "p.stuck", record: fails("offer"), critical: false },
    { id: "p.ok", record: verified },
    { id: "p.new", record: verified },
    { id: "p.rescued", record: verified },
    { id: "p.help", record: verified },
    { id: "p.test", record: verified },
    { id: "p.idle", record: untested },
  ]),
  evaluated("C2", [{ id: "q", record: rescue }]),
  evaluated("C4", [{ id: "s", record: verified }]),
]);
const result = compareRehearsals(before, after);

describe("compareRehearsals", () => {
  it("classifies every promise", () => {
    const trends = Object.fromEntries(result.sheets[0]?.promises.map((p) => [p.id, p.trend]) ?? []);
    expect(trends).toEqual({
      "p.fix": "fixed",
      "p.break": "regressed",
      "p.stuck": "still_failing",
      "p.ok": "still_passing",
      "p.gone": "removed",
      "p.rescued": "fixed",
      "p.help": "fixed",
      "p.test": "other",
      "p.idle": "other",
      "p.new": "added",
    });
  });

  it("classifies verdicts, counts regressions and keeps the names", () => {
    expect(result.sheets.map((s) => [s.id, s.trend])).toEqual([
      ["C1", "regressed"],
      ["C2", "regressed"],
      ["C3", "removed"],
      ["C4", "added"],
    ]);
    expect(result.sheets.map((s) => s.customer)).toHaveLength(4);
    expect(result.sheet_counts.regressed).toBe(2);
    expect(result.promise_counts.regressed).toBe(2);
    expect(result.regressions).toBe(4);
    expect(result.product).toBe("CellarList");
    expect(result.before).toEqual({ name: "a", revision: "main@1" });
  });

  it("sees an improvement and an unchanged sheet", () => {
    const better = compareRehearsals(after, before);
    expect(better.sheets.map((s) => s.trend)).toEqual(["improved", "improved", "removed", "added"]);
    const same = compareRehearsals(before, before);
    expect(same.sheet_counts.same).toBe(3);
    expect(same.regressions).toBe(0);
  });
});

describe("compare rehearsals · notices and page", () => {
  it("refuses two different products and merges the notices of both runs", () => {
    expect(productMismatch(before, after)).toBeNull();
    expect(productMismatch(before, { ...after, product: "Other" })).toBe(
      'a is of "CellarList" and b of "Other": a comparison needs the same product',
    );
    expect(result.notices).toEqual(["both runs: shared", "before: only before"]);
    expect(mergeNotices([], ["x"])).toEqual(["after: x"]);
    const page = renderCompare({ comparison: result, version: "1" });
    expect(page).toContain("both runs: shared");
  });

  it("renders the page with escaped text and no script", () => {
    const page = renderCompare({ comparison: result, version: "9.9.9" });
    expect(page).toContain("Run Comparison");
    expect(page).toContain("main@1 → main@2");
    expect(page).toContain("Verdict of C1");
    expect(page).toContain("critical");
    expect(page).toContain("Rehearsal comparison");
    expect(page).not.toContain("<script");
    expect(page).toContain("default-src &#39;none&#39;");
    expect(page).toContain("absent");
    expect(page).not.toContain("p.idle");
    const better = renderCompare({ comparison: compareRehearsals(after, before), version: "1" });
    expect(better).toContain("Verdict of C1");
    expect(better).toContain("Fixed");
  });

  it("says when nothing moved or nothing got worse", () => {
    const quiet = renderCompare({ comparison: compareRehearsals(after, after), version: "1" });
    expect(quiet).toContain("No regressions since the earlier run");
    const empty = compareRehearsals(rehearsal("b", []), rehearsal("b", []));
    expect(renderCompare({ comparison: empty, version: "1" })).toContain(
      "Nothing changed between the two runs",
    );
    const one = compareRehearsals(
      rehearsal("a", [evaluated("C1", [{ id: "p", record: verified, critical: false }])]),
      rehearsal("b", [evaluated("C1", [{ id: "p", record: rescue, critical: false }])]),
    );
    expect(renderCompare({ comparison: one, version: "1" })).toContain("1 regression since");
  });
});

const cap = (id: string, extra: Partial<ProductMap["capabilities"][number]> = {}) => ({
  id,
  domain: "Menu <b>",
  title: `Capability ${id}`,
  critical: true,
  testable: true,
  ...extra,
});

const map: ProductMap = {
  version: 1,
  product: "CellarList",
  capabilities: [
    cap("fix"),
    cap("break"),
    cap("stuck"),
    cap("ok"),
    cap("new"),
    cap("lost"),
    cap("minor", { critical: false }),
    cap("help", { critical: false }),
    cap("idle"),
    cap("nope", { testable: false, untestable_reason: "none" }),
  ],
};

function side(
  name: string,
  lines: Array<[string, Parameters<typeof evaluated>[1][number]["record"]]>,
  m = map,
): CoverageSide {
  const run: RehearsalRun = {
    name,
    revision: name,
    report: null,
    notices: [],
    sheets: [
      evaluated(
        "C1",
        lines.map(([capability, record], i) => ({ id: `p${i}`, capability, record })),
      ),
    ],
  };
  const coverage = computeCoverage(m, [run]);
  if (!coverage.ok) throw new Error("fixture");
  return { name, revision: name, coverage };
}

describe("compareCoverage", () => {
  const before = side("a", [
    ["fix", fails("product")],
    ["break", verified],
    ["stuck", fails("offer")],
    ["ok", verified],
    ["lost", verified],
    ["minor", verified],
    ["help", configured],
  ]);
  const after = side("b", [
    ["fix", verified],
    ["break", rescue],
    ["stuck", fails("offer")],
    ["ok", verified],
    ["new", fails("product")],
    ["help", configured],
  ]);
  const result = compareCoverage(before, after);

  it("classifies every capability", () => {
    expect(Object.fromEntries(result.capabilities.map((c) => [c.capability.id, c.trend]))).toEqual({
      fix: "fixed",
      break: "regressed",
      stuck: "still_failing",
      ok: "still_passing",
      new: "newly_covered",
      lost: "regressed",
      minor: "untested",
      help: "unchanged",
      idle: "untested",
      nope: "untested",
    });
    expect(result.regressions).toBe(2);
    expect(result.product).toBe("CellarList");
  });

  it("treats a capability absent from the earlier map as untested", () => {
    const smaller = side("a", [["fix", verified]], { ...map, capabilities: [cap("fix")] });
    const grown = compareCoverage(smaller, after);
    expect(grown.capabilities.find((c) => c.capability.id === "new")?.before).toBe("untested");
  });

  it("renders the page", () => {
    const page = renderCompare({ comparison: result, version: "9.9.9" });
    expect(page).toContain("Coverage comparison");
    expect(page).toContain("Capability break");
    expect(page).toContain("verified → failed");
    expect(page).not.toContain("<script");
    const better = compareCoverage(after, before);
    expect(renderCompare({ comparison: better, version: "1" })).toContain("Fixed");
  });
});
