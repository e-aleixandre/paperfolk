import { describe, expect, it } from "vitest";
import { priorities } from "../../src/core/priorities.js";
import type { Report } from "../../src/core/schemas.js";
import { configured, evaluated, fails, rescue, untested, verified } from "./evaluated.js";

const finding = (
  id: string,
  sheet: string,
  promise: string,
  extra: Partial<Report["findings"][number]> = {},
): Report["findings"][number] => ({
  id,
  title: `Finding ${id}`,
  sheet,
  promise,
  area: "product",
  severity: "blocker",
  after_intervention: false,
  evidence: [{ type: "screenshot", path: "screenshots/ok.png" }],
  ...extra,
});

describe("priorities (What to fix first)", () => {
  it("orders by level, then area, and names the finding behind each block", () => {
    const c1 = evaluated(
      "C1",
      [
        { id: "a", record: untested },
        { id: "b", record: fails("offer") },
        { id: "c", record: fails("product") },
        { id: "d", record: fails("delivery") },
        { id: "e", record: rescue },
        { id: "f", record: verified },
        { id: "g", record: fails("product"), critical: false },
        { id: "h", record: configured },
      ],
      ["Onboarding guide"],
    );
    const findings = [
      finding("H1", "C1", "c"),
      finding("H2", "C1", "c", { title: "Finding H1" }),
      finding("H3", "C1", "b", { severity: "friction", area: "offer" }),
    ];
    expect(priorities([c1], findings)).toEqual([
      {
        level: "do_not_ship",
        title: "Finding H1",
        sheets: ["C1"],
        area: "product",
        promise: "c",
        origin: "unknown",
      },
      {
        level: "do_not_ship",
        title: "Promise b",
        sheets: ["C1"],
        area: "offer",
        promise: "b",
        origin: null,
      },
      {
        level: "do_not_ship",
        title: "Promise e",
        sheets: ["C1"],
        area: "offer",
        promise: "e",
        origin: null,
      },
      {
        level: "insufficient_evidence",
        title: "Promise d",
        sheets: ["C1"],
        area: "delivery",
        promise: "d",
        origin: null,
      },
      {
        level: "insufficient_evidence",
        title: "Not tested: Promise a",
        sheets: ["C1"],
        area: null,
        promise: "a",
        origin: null,
      },
      {
        level: "ship_with_help",
        title: "Fill in the phone number",
        sheets: ["C1"],
        area: "delivery",
        promise: null,
        origin: null,
      },
      {
        level: "ship_with_help",
        title: "Onboarding guide",
        sheets: ["C1"],
        area: "delivery",
        promise: null,
        origin: null,
      },
    ]);
  });

  it("merges the same problem found in several customers", () => {
    const c1 = evaluated("C1", [{ id: "a", record: fails("product") }]);
    const c2 = evaluated("C2", [{ id: "a", record: fails("product") }]);
    const found = [
      finding("H1", "C1", "a", { title: "Sign-up without price" }),
      finding("H2", "C2", "a", { title: "Sign-up without price" }),
    ];
    expect(priorities([c1, c2], found)).toEqual([
      {
        level: "do_not_ship",
        title: "Sign-up without price",
        sheets: ["C1", "C2"],
        area: "product",
        promise: "a",
        origin: "unknown",
      },
    ]);
  });

  it("is empty when nothing decides against a plain delivery", () => {
    expect(priorities([evaluated("C1", [{ id: "a", record: verified }])], [])).toEqual([]);
  });
});

it("shows, for a merged problem, the origin that asks for more attention", () => {
  const c1 = evaluated("C1", [{ id: "a", record: fails("product") }]);
  const c2 = evaluated("C2", [{ id: "a", record: fails("product") }]);
  const first = finding("H1", "C1", "a", { title: "Same" });
  const second = finding("H2", "C2", "a", { title: "Same" });
  const evidence = [{ type: "screenshot", path: "screenshots/live.png" }] as const;
  const from = (type: "new" | "existing", finding: Report["findings"][number]) => ({
    ...finding,
    origin: { type, reason: "seen live", evidence: [...evidence] },
  });
  const origins = (...list: Report["findings"]) => priorities([c1, c2], list).map((p) => p.origin);
  expect(origins(from("existing", first), from("new", second))).toEqual(["new"]);
  expect(origins(from("new", first), from("existing", second))).toEqual(["new"]);
  expect(origins(from("existing", first), second)).toEqual(["unknown"]);
});
