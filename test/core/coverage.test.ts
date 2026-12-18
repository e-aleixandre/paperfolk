import { describe, expect, it } from "vitest";
import { computeCoverage, gaps, percent, type RehearsalRun } from "../../src/core/coverage.js";
import { renderCoverage } from "../../src/core/coverage-html.js";
import { type ProductMap, ProductMapSchema } from "../../src/core/schemas.js";
import { configured, evaluated, fails, rescue, untested, verified } from "./evaluated.js";

const cap = (id: string, extra: Partial<ProductMap["capabilities"][number]> = {}) => ({
  id,
  domain: id.startsWith("floor") ? "Floor" : "Menu <b>",
  title: `Capability ${id}`,
  critical: true,
  testable: true,
  ...extra,
});

const map: ProductMap = {
  version: 1,
  product: "CellarList",
  revision: "main@1",
  capabilities: [
    cap("menu.create"),
    cap("menu.price", { critical: false }),
    cap("menu.qr"),
    cap("floor.sell-out"),
    cap("floor.notifications", { testable: false, untestable_reason: "no WhatsApp" }),
    cap("floor.clock", { testable: false, untestable_reason: "no clock" }),
    cap("floor.table"),
    cap("floor.new", { critical: false }),
  ],
};

const failing: RehearsalRun = {
  name: "rehearsals/launch",
  revision: "main@1",
  report: "rehearsals/launch/report.html",
  notices: ["web has 1 file with uncommitted changes"],
  sheets: [
    evaluated("C1", [
      { id: "C1.create", capability: "menu.create", record: fails("product") },
      { id: "C1.price", capability: "menu.price", record: verified },
      { id: "C1.unlinked", record: verified },
      { id: "C1.table", capability: "floor.table", record: configured },
      { id: "C1.clock", capability: "floor.clock", record: verified },
    ]),
  ],
};

const clean: RehearsalRun = {
  name: "rehearsals/feature",
  revision: "main@2",
  report: null,
  notices: [],
  sheets: [
    evaluated("C1", [
      { id: "C1.create", capability: "menu.create", record: verified },
      { id: "C1.price", capability: "menu.price", record: untested },
      { id: "C1.qr", capability: "menu.qr", record: verified },
      { id: "C1.sell-out", capability: "floor.sell-out", record: verified },
      { id: "C1.sell-out-2", capability: "floor.sell-out", record: untested },
      { id: "C1.notifications", capability: "floor.notifications", record: untested },
    ]),
  ],
};

describe("computeCoverage", () => {
  const result = computeCoverage(map, [failing, clean]);
  if (!result.ok) throw new Error("fixture");

  it("separates coverage from success, and a failure is never approved", () => {
    const states = Object.fromEntries(result.capabilities.map((c) => [c.capability.id, c.state]));
    expect(states).toEqual({
      "menu.create": "failed",
      "menu.price": "partial",
      "menu.qr": "verified",
      "floor.sell-out": "partial",
      "floor.notifications": "not_testable",
      "floor.clock": "verified",
      "floor.table": "after_intervention",
      "floor.new": "untested",
    });
    expect(result.summary).toEqual({
      total: 8,
      applicable: 7,
      covered: 6,
      byState: {
        verified: 2,
        after_intervention: 1,
        partial: 2,
        failed: 1,
        untested: 1,
        not_testable: 1,
      },
    });
    expect(percent(result.summary.covered, result.summary)).toBe(85);
    expect(percent(1, { ...result.summary, applicable: 0 })).toBe(0);
    // Bad news rounds up: one failure in 101 is never "0 %".
    expect(percent(1, { ...result.summary, applicable: 101 }, true)).toBe(1);
    expect(percent(1, { ...result.summary, applicable: 101 })).toBe(0);
    expect(percent(5, { ...result.summary, applicable: 13 }, true)).toBe(38);
    expect(percent(0, result.summary, true)).toBe(0);
  });

  it("keeps conflicts, revisions and unlinked promises visible", () => {
    expect(result.capabilities[0]?.conflict).toBe(true);
    expect(result.notices).toEqual([
      "rehearsals/launch: web has 1 file with uncommitted changes",
      "the rehearsals are not of the same revision (main@1, main@2)",
      "map.yaml is for main@1 and some rehearsals are of another revision",
      "menu.create: some rehearsals verify it and others see it fail; counted as failed",
      "floor.clock is listed as not testable but was rehearsed: review map.yaml",
      "1 promise is not linked to the map (no capability:): it does not count towards coverage",
    ]);
    const two = computeCoverage({ version: 1, product: "P", capabilities: map.capabilities }, [
      {
        ...clean,
        sheets: [
          evaluated("C1", [
            { id: "a", record: verified },
            { id: "b", record: verified },
          ]),
        ],
      },
    ]);
    expect(two.ok && two.notices).toEqual([
      "2 promises are not linked to the map (no capability:): they do not count towards coverage",
    ]);
  });

  it("lists open gaps critical first: never tried, then failed", () => {
    expect(gaps(result.capabilities).map((c) => c.capability.id)).toEqual([
      "menu.create",
      "floor.new",
    ]);
    const extra = computeCoverage(
      { ...map, capabilities: [cap("x", { critical: false }), cap("y")] },
      [
        {
          ...clean,
          sheets: [evaluated("C1", [{ id: "a", capability: "x", record: fails("offer") }])],
        },
      ],
    );
    expect(extra.ok && gaps(extra.capabilities).map((c) => c.capability.id)).toEqual(["y", "x"]);
  });
});

describe("computeCoverage · rescues", () => {
  it("counts a rescue as a failure and a gap, as the verdict does", () => {
    const rescued = computeCoverage(
      { version: 1, product: "P", capabilities: [cap("a"), cap("b")] },
      [
        {
          ...clean,
          sheets: [
            evaluated("C1", [
              { id: "x", capability: "a", record: rescue },
              { id: "y", capability: "b", record: verified },
            ]),
            evaluated("C2", [{ id: "z", capability: "a", record: verified }]),
          ],
        },
      ],
    );
    if (!rescued.ok) throw new Error("fixture");
    expect(rescued.capabilities.map((c) => [c.state, c.conflict])).toEqual([
      ["failed", true],
      ["verified", false],
    ]);
    expect(gaps(rescued.capabilities).map((c) => c.capability.id)).toEqual(["a"]);
    expect(renderCoverage({ coverage: rescued, version: "2" })).toContain(
      "x · rescued (counts as failed)",
    );
  });

  it("refuses a promise that cites a capability missing from the map", () => {
    const bad = computeCoverage(map, [
      {
        ...clean,
        sheets: [evaluated("C2", [{ id: "C2.x", capability: "nope", record: verified }])],
      },
    ]);
    expect(bad).toEqual({
      ok: false,
      problems: [
        {
          where: "rehearsals/feature → C2 → C2.x",
          message: 'cites capability "nope", which does not exist in map.yaml',
        },
      ],
    });
  });
});

describe("renderCoverage", () => {
  const result = computeCoverage(map, [failing, clean]);
  if (!result.ok) throw new Error("fixture");
  const page = renderCoverage({ coverage: result, version: "2.0.0" });

  it("matches each gap to its original capability even when ordered by urgency", () => {
    const links = Array.from(page.matchAll(/href="#cap-(\d+)"/g), (match) => Number(match[1]));
    expect(links).toEqual([0, 7]);
    for (const i of links) {
      const row = page.split(`<li id="cap-${i}">`)[1]?.split("</li>")[0];
      expect(row).toContain(map.capabilities[i]?.title);
    }
    expect(page).toContain("<dt>Covered</dt><dd>85%</dd>");
    expect(page).toContain("<dt>Verified</dt><dd>28%</dd>");
    expect(page).toContain("<dt>Failed</dt><dd>1</dd>");
    expect(page).toContain("<dt>Untested</dt><dd>1</dd>");
    expect(page).toContain('content="default-src &#39;none&#39;; img-src &#39;self&#39;');
  });

  it("is self-contained, escaped and states both numbers", () => {
    expect(page).not.toMatch(/<script|https?:\/\/|<link|@import|url\(/);
    expect(page).toContain("Menu &lt;b&gt;");
    expect(page).toContain("85 % of the product covered; 28 % verified");
    expect(page).toContain("6 of 7 testable capabilities attempted · 1 failed (14%)");
    expect(page).toContain('<span class="s-verified" style="flex-grow:2"></span>');
    expect(page).toContain("Open gaps · 2");
    expect(page).toContain("CONFLICT");
    expect(page).toContain("no WhatsApp");
    expect(page).toContain("No rehearsal has touched it yet.");
    expect(page).toContain('<a href="rehearsals/launch/report.html">rehearsals/launch</a>');
    expect(page).toContain("(rehearsals/feature · C1)");
    expect(page).toContain("main@1</dd>");
    expect(page).toContain("2 intact reports");
  });

  it("covers the empty cases", () => {
    const solo = computeCoverage({ version: 1, product: "P", capabilities: [cap("a")] }, [
      { ...clean, sheets: [evaluated("C1", [{ id: "a", capability: "a", record: verified }])] },
    ]);
    if (!solo.ok) throw new Error("fixture");
    const cleanPage = renderCoverage({ coverage: solo, version: "2" });
    expect(cleanPage).toContain(
      "Every testable capability has been attempted and none has failed.",
    );
    expect(cleanPage).not.toContain("<strong>Notices</strong>");
    expect(cleanPage).toContain("1 intact report");
    expect(cleanPage).toContain("main@2</dd>");
    const none = computeCoverage(
      {
        version: 1,
        product: "P",
        capabilities: [cap("a", { testable: false, untestable_reason: "x" })],
      },
      [],
    );
    if (!none.ok) throw new Error("fixture");
    expect(renderCoverage({ coverage: none, version: "2" })).toContain(
      "No capability in the map can be rehearsed in this environment",
    );
  });
});

describe("ProductMapSchema", () => {
  it("needs a reason for what cannot be rehearsed, and unique ids", () => {
    const parse = (capabilities: unknown[]) =>
      ProductMapSchema.safeParse({ version: 1, product: "P", capabilities }).error?.issues.map(
        (i) => i.message,
      );
    expect(parse([cap("a")])).toBe(undefined);
    expect(parse([cap("a", { testable: false })])).toEqual([
      "an untestable capability must say why (untestable_reason)",
    ]);
    expect(parse([cap("a", { untestable_reason: "x" })])).toEqual([
      "untestable_reason only applies with testable: false",
    ]);
    expect(parse([cap("a"), cap("a")])).toEqual(["duplicate capability: a"]);
  });
});
