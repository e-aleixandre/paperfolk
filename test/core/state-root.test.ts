import { describe, expect, it } from "vitest";
import type { CheckInput } from "../../src/core/check.js";
import { type Sheet, SheetSchema } from "../../src/core/schemas.js";
import { input, probe, problemsOf, rehearsal, report, sheet, snap, withEvidence } from "./base.js";

// Two customers in one reader. C1 is Casa Uno; everything about Casa Dos is
// somebody else's proof.

const state = (one: number, two: number, extra: unknown[] = []) => ({
  "opening.hours": one,
  restaurants: [
    { id: "casa-1", slug: "uno", name: "Casa Uno", dishes: [{ id: 7, price: one }] },
    { id: "casa-2", slug: "dos", name: "Casa Dos", dishes: [{ id: 8, price: two }] },
    ...extra,
  ],
});
const later = { taken_at: "2026-12-18T08:20:00.000Z" };
// Listed newest first: the order on disk must not decide which one is "before".
const snapshots = [
  snap("S_1", state(2, 2, [{ id: "casa-3", dishes: [] }]), later),
  snap("S_0", state(1, 1)),
];

function rooted(value: CheckInput, state_root: string | undefined): CheckInput {
  const own: Sheet = { ...sheet, ...(state_root !== undefined && { state_root }) };
  return {
    ...value,
    sheets: [{ file: "sheets/c1.yaml", sheet: own }],
    rehearsal: { ...rehearsal, snapshot: { ...rehearsal.snapshot, label_field: "name" } },
    probe: { ...probe, snapshots, diffFile: () => true },
  };
}
const diff = (change?: string) => ({ type: "diff", from: "S_0", to: "S_1", change });
const field = (path?: string) => ({ type: "snapshot", tag: "S_1", field: path });
const refused = (evidence: unknown, root: string | undefined = "restaurants[id=casa-1]") =>
  problemsOf(rooted(withEvidence([evidence]), root)).map((p) =>
    p.replace(/^.*evidence\[0\]: /, ""),
  );

describe("state_root", () => {
  it("accepts the root and anything inside it, in every form a path can take", () => {
    for (const change of [
      "restaurants[id=casa-1]",
      "restaurants[id=casa-1].dishes[id=7].price",
      "restaurants[id=casa-1] (Casa Uno).dishes[id=7].price",
    ]) {
      expect(refused(diff(change)), change).toEqual([]);
      expect(refused(diff(change), "restaurants.[slug=uno]"), change).toEqual([]);
    }
    for (const path of [
      "restaurants[0]",
      "restaurants.0.dishes.0.price",
      "restaurants[slug=uno]",
    ]) {
      expect(refused(field(path)), path).toEqual([]);
    }
    expect(refused(diff("restaurants[id=casa-3]"), "restaurants[id=casa-3]")).toEqual([]);
    expect(refused(diff("opening.hours"), "opening")).toEqual([]);
  });

  it("rejects another customer's data, and a path above the root", () => {
    const outside = (path: string) =>
      `"${path}" is not inside restaurants[id=casa-1], the state_root of C1: cite a path of that customer's own data`;
    for (const change of [
      "restaurants",
      "restaurants[id=casa-2].dishes[id=8].price",
      "restaurants[id=casa-2] (Casa Dos).dishes[id=8].price",
      "restaurants[id=casa-3]",
    ]) {
      expect(refused(diff(change)), change).toEqual([outside(change)]);
    }
    expect(refused(field("restaurants[1].dishes"))).toEqual([outside("restaurants[1].dishes")]);
    expect(refused(field("restaurants"))).toEqual([outside("restaurants")]);
    expect(refused(diff())).toEqual([
      "cites the state of every customer: add a change inside restaurants[id=casa-1], the state_root of C1",
    ]);
    expect(refused(field())[0]).toContain("add a field inside restaurants[id=casa-1]");
  });

  it("is not needed: without it any path that exists is accepted, as before", () => {
    const loose = (evidence: unknown) => problemsOf(rooted(withEvidence([evidence]), undefined));
    expect(loose(diff("restaurants"))).toEqual([]);
    expect(loose(field())).toEqual([]);
  });

  it("also covers the findings of that sheet, and keeps the first problem of a bad path", () => {
    const finding = (evidence: unknown) => {
      const base = { id: "F1", title: "x", sheet: "C1", area: "product", severity: "friction" };
      return rooted(
        input({ report: report({ findings: [{ ...base, evidence: [evidence] }] }) }),
        "restaurants[id=casa-1]",
      );
    };
    expect(problemsOf(finding(diff("restaurants[id=casa-2].dishes")))[0]).toContain(
      "report.json → findings[F1].evidence[0]: ",
    );
    expect(problemsOf(finding(field("nope")))).toEqual([
      'report.json → findings[F1].evidence[0]: snapshot S_1 does not contain "nope" (there is no "nope")',
    ]);
  });

  it("is refused in the sheet when it cannot be read as a path", () => {
    const parse = (state_root: string) =>
      SheetSchema.safeParse({ ...sheet, state_root }).error?.issues.map((i) => i.message);
    expect(parse("restaurants[id=casa-1]")).toBe(undefined);
    expect(parse("restaurants[id=casa-1")).toEqual(["a [ is never closed"]);
  });
});
