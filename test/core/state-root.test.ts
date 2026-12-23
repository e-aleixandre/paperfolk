import { describe, expect, it } from "vitest";
import type { CheckInput } from "../../src/core/check.js";
import { type Sheet, SheetSchema } from "../../src/core/schemas.js";
import { input, probe, problemsOf, rehearsal, report, sheet, snap, withEvidence } from "./base.js";

// Two customers in one reader. C1 is Harbor; everything about Nomad is
// somebody else's proof.

const state = (one: number, two: number, extra: unknown[] = []) => ({
  "opening.hours": one,
  venues: [
    { id: "venue-1", slug: "one", name: "Harbor", dishes: [{ id: 7, price: one }] },
    { id: "venue-2", slug: "two", name: "Nomad", dishes: [{ id: 8, price: two }] },
    ...extra,
  ],
});
const later = { taken_at: "2026-12-18T08:20:00.000Z" };
// Listed newest first: the order on disk must not decide which one is "before".
const snapshots = [
  snap("S_1", state(2, 2, [{ id: "venue-3", dishes: [] }]), later),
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
const refused = (evidence: unknown, root: string | undefined = "venues[id=venue-1]") =>
  problemsOf(rooted(withEvidence([evidence]), root)).map((p) =>
    p.replace(/^.*evidence\[0\]: /, ""),
  );

describe("state_root", () => {
  it("accepts the root and anything inside it, in every form a path can take", () => {
    for (const change of [
      "venues[id=venue-1]",
      "venues[id=venue-1].dishes[id=7].price",
      "venues[id=venue-1] (Harbor).dishes[id=7].price",
    ]) {
      expect(refused(diff(change)), change).toEqual([]);
      expect(refused(diff(change), "venues.[slug=one]"), change).toEqual([]);
    }
    for (const path of ["venues[0]", "venues.0.dishes.0.price", "venues[slug=one]"]) {
      expect(refused(field(path)), path).toEqual([]);
    }
    expect(refused(diff("venues[id=venue-3]"), "venues[id=venue-3]")).toEqual([]);
  });

  it("rejects another customer's data, and a path above the root", () => {
    const outside = (path: string) =>
      `"${path}" is not inside venues[id=venue-1], the state_root of C1: cite a change of that customer's own data, or a snapshot with a field inside that root`;
    for (const change of [
      "venues",
      "venues[id=venue-2].dishes[id=8].price",
      "venues[id=venue-2] (Nomad).dishes[id=8].price",
      "venues[id=venue-3]",
    ]) {
      expect(refused(diff(change)), change).toEqual([outside(change)]);
    }
    expect(refused(field("venues[1].dishes"))).toEqual([outside("venues[1].dishes")]);
    expect(refused(field("venues"))).toEqual([outside("venues")]);
    expect(refused(diff())).toEqual([
      "cites the state of every customer: add a change inside venues[id=venue-1], the state_root of C1",
    ]);
    expect(refused(field())[0]).toContain("add a field inside venues[id=venue-1]");
  });

  it("is not needed: without it any path that exists is accepted, as before", () => {
    const loose = (evidence: unknown) => problemsOf(rooted(withEvidence([evidence]), undefined));
    expect(loose(diff("venues"))).toEqual([]);
    expect(loose(field())).toEqual([]);
  });

  it("also covers the findings of that sheet, and keeps the first problem of a bad path", () => {
    const finding = (evidence: unknown) => {
      const base = { id: "F1", title: "x", sheet: "C1", area: "product", severity: "friction" };
      return rooted(
        input({ report: report({ findings: [{ ...base, evidence: [evidence] }] }) }),
        "venues[id=venue-1]",
      );
    };
    expect(problemsOf(finding(diff("venues[id=venue-2].dishes")))[0]).toContain(
      "report.json → findings[F1].evidence[0]: ",
    );
    expect(problemsOf(finding(field("nope")))).toEqual([
      'report.json → findings[F1].evidence[0]: snapshot S_1 does not contain "nope" (there is no "nope")',
    ]);
  });

  it("is refused in the sheet when it cannot be read as a path", () => {
    const parse = (state_root: string) =>
      SheetSchema.safeParse({ ...sheet, state_root }).error?.issues.map((i) => i.message);
    expect(parse("venues[id=venue-1]")).toBe(undefined);
    expect(parse("venues[id=venue-1")).toEqual(["a [ is never closed"]);
  });
});

type Data = Record<string, unknown>;

/** What check says of one piece of evidence for a promise that changes state. */
function judged(before: Data, after: Data, root: string, evidence: unknown): string[] {
  const value = rooted(withEvidence([evidence]), root);
  const promises = sheet.promises.map((p) => ({ ...p, mutates_state: p.id === "C1.a" }));
  return problemsOf({
    ...value,
    sheets: [{ file: "sheets/c1.yaml", sheet: { ...sheet, promises, state_root: root } }],
    probe: { ...value.probe, snapshots: [snap("S_1", after, later), snap("S_0", before)] },
  });
}
const venue = (name: string, qty: number, ids = true) => ({
  ...(ids && { id: name }),
  slug: name,
  qty,
});
const unproven = expect.stringContaining("nothing proves the change");

describe("state_root · a reordered list", () => {
  const before = { venues: [venue("harbor", 13), venue("nomad", 27)] };

  it("compares each customer with itself, whatever position the evidence names", () => {
    const same = { venues: [venue("nomad", 27), venue("harbor", 13)] };
    // Harbor now holds what Nomad had in that position.
    const changed = { venues: [venue("nomad", 27), venue("harbor", 27)] };
    for (const path of ["venues[1].qty", "venues.1.qty", "venues[id=harbor].qty", "venues[1]"]) {
      expect(judged(before, same, "venues[id=harbor]", field(path)), path).toEqual([unproven]);
      expect(judged(before, changed, "venues[id=harbor]", field(path)), path).toEqual([]);
    }
  });

  it("counts a field of something the customer has just added", () => {
    const menu = (...dishes: unknown[]) => ({ venues: [{ ...venue("harbor", 1), dishes }] });
    const path = "venues[id=harbor].dishes[id=7].price";
    const added = menu({ id: 7, price: 4 });
    expect(judged(menu(), added, "venues[id=harbor]", field(path))).toEqual([]);
    const moved = menu({ id: 8, price: 2 }, { id: 7, price: 4 });
    expect(judged(added, moved, "venues[id=harbor]", field(path))).toEqual([unproven]);
  });

  it("does not trust a position in a list without ids, and says how to cite it", () => {
    const from = { venues: [venue("harbor", 1, false), venue("nomad", 5, false)] };
    const to = { venues: [venue("nomad", 5, false), venue("harbor", 2, false)] };
    const cite = (evidence: unknown) => judged(from, to, "venues[slug=harbor]", evidence);
    expect(cite(diff("venues[1].qty"))[0]).toContain("or a snapshot with a field inside that root");
    expect(cite(field("venues[slug=harbor].qty"))).toEqual([]);
  });

  it("takes a customer that was not there before as new only if the diff sees it appear", () => {
    const joined = { venues: [venue("opal", 1), ...before.venues] };
    expect(judged(before, joined, "venues[id=opal]", field("venues[0].qty"))).toEqual([]);
    expect(judged(before, joined, "venues[id=opal]", diff("venues[id=opal]"))).toEqual([]);
    const renamed = { venues: [{ ...venue("harbor", 13), slug: "opal" }, venue("nomad", 27)] };
    expect(judged(before, renamed, "venues[slug=opal]", field("venues[0].qty"))).toEqual([
      unproven,
    ]);
    const left = { venues: [venue("nomad", 27)] };
    expect(judged(before, left, "venues[id=harbor]", diff("venues[id=harbor]"))).toEqual([]);
  });
});

describe("state_root · keys with a dot or a bracket", () => {
  const shops = (own: number, others: number) => ({
    customers: { shop: { qty: own }, "shop.uk": { qty: others }, "shop[1]": { qty: others } },
  });
  const cite = (from: Data, to: Data, change: string) =>
    judged(from, to, "customers.shop", diff(change));

  it("never takes a sibling key for the customer", () => {
    for (const change of ["customers.shop.uk.qty", "customers.shop[1].qty"]) {
      expect(cite(shops(1, 1), shops(1, 2), change)[0]).toContain(
        `"${change}" is not inside customers.shop`,
      );
    }
    expect(cite(shops(1, 1), shops(1, 2), "customers.shop")[0]).toContain(
      'nothing changed at "customers.shop": the diff only prints something like it',
    );
    expect(cite(shops(1, 1), shops(2, 1), "customers.shop")).toEqual([]);
  });

  it("accepts such a key inside the customer, and refuses a path that names both", () => {
    const rate = (value: number) => ({ venues: [{ ...venue("harbor", 1), "tax.rate": value }] });
    const change = diff("venues[id=harbor].tax.rate");
    expect(judged(rate(1), rate(2), "venues[slug=harbor]", change)).toEqual([]);
    const twins = (qty: number) => ({ customers: { shop: { uk: { qty } }, "shop.uk": { qty } } });
    const path = "customers.shop.uk.qty";
    expect(cite(twins(1), twins(2), path)[0]).toContain(
      "names changes inside and outside customers.shop, the state_root of C1: cite a snapshot",
    );
    expect(judged(twins(1), twins(2), "customers.shop", field(path))).toEqual([]);
  });

  it("says when the root picks nothing", () => {
    const typo = judged(shops(1, 1), shops(2, 1), "customers.shop", field("customers.none"));
    expect(typo[0]).toContain('does not contain "customers.none"');
    for (const evidence of [diff("customers.shop.qty"), field("customers.shop.qty")]) {
      expect(judged(shops(1, 1), shops(2, 1), "customers.gone", evidence)[0]).toContain(
        'picks nothing there (there is no "gone")',
      );
    }
  });
});
