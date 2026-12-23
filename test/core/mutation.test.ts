import { describe, expect, it } from "vitest";
import { checkReport, fieldValue } from "../../src/core/check.js";
import { repoFor } from "../../src/core/evidence.js";
import { RehearsalSchema, type Sheet } from "../../src/core/schemas.js";
import {
  input,
  probe,
  problemsOf,
  rehearsal,
  report,
  screenshot,
  sheet,
  snap,
  withEvidence,
} from "./base.js";

// A promise that writes business state needs proof from the state reader;
// the screen alone cannot tell a saved record from a toast over a failure.

const mutates: Sheet = {
  ...sheet,
  promises: [
    { id: "C1.a", text: "Books a group", critical: true, mutates_state: true },
    ...sheet.promises.slice(1),
  ],
};

const withRecord = (a: Record<string, unknown>) =>
  input({
    sheets: [{ file: "sheets/c1.yaml", sheet: mutates }],
    report: report({}, { promises: [a, { id: "C1.b", state: "untested", reason: "no channel" }] }),
  });

describe("mutates_state", () => {
  it("refuses a state-changing promise verified with screenshots alone", () => {
    expect(
      problemsOf(withRecord({ id: "C1.a", state: "verified", evidence: [screenshot] })),
    ).toEqual([
      "report.json → sheets[C1].promises[C1.a]: changes state (mutates_state: true) and nothing proves the change: cite a diff with a change (the path that changed) or a snapshot with a field that differs from the first snapshot, or explain in no_reader why the reader cannot see it",
    ]);
  });

  it("accepts it with a snapshot or diff, or with a stated reason that shows in the report", () => {
    const snapshot = { type: "snapshot", tag: "S_1", field: "summary.tables" };
    expect(
      problemsOf(withRecord({ id: "C1.a", state: "verified", evidence: [screenshot, snapshot] })),
    ).toEqual([]);
    const diff = { type: "diff", from: "S_0", to: "S_1", change: "accounts" };
    expect(problemsOf(withRecord({ id: "C1.a", state: "verified", evidence: [diff] }))).toEqual([]);
    const result = checkReport(
      withRecord({
        id: "C1.a",
        state: "verified",
        evidence: [screenshot],
        no_reader: "the reader cannot see drafts",
      }),
    );
    expect(result.ok && result.notices).toEqual([
      "C1.a changes state and was accepted without a reader: the reader cannot see drafts",
    ]);
  });

  it("does not take an empty diff, the baseline or a bare snapshot as proof of a change", () => {
    const same = [
      snap("S_0", { n: 1, m: 1 }),
      snap("S_1", { n: 1, m: 2 }, { taken_at: "2026-12-18T08:20:00.000Z" }),
    ];
    const value = (
      evidence: unknown[],
      state: Record<string, unknown> = { state: "verified" },
    ) => ({
      ...withRecord({ id: "C1.a", ...state, evidence }),
      probe: { ...probe, snapshots: same, diffFile: () => true },
    });
    const refused = "changes state (mutates_state: true) and nothing proves the change";
    expect(problemsOf(value([{ type: "diff", from: "S_0", to: "S_1" }]))[0]).toContain(refused);
    expect(problemsOf(value([{ type: "snapshot", tag: "S_0", field: "n" }]))[0]).toContain(refused);
    expect(problemsOf(value([{ type: "snapshot", tag: "S_1" }]))[0]).toContain(refused);
    // Something else changed (m), but not what the promise cites (n).
    const refusedBy = (evidence: unknown[]) =>
      problemsOf(value(evidence)).some((p) => p.includes(refused));
    expect(refusedBy([{ type: "snapshot", tag: "S_1", field: "n" }])).toBe(true);
    expect(refusedBy([{ type: "snapshot", tag: "S_1", field: "x" }])).toBe(true);
    expect(refusedBy([{ type: "snapshot", tag: "S_9", field: "m" }])).toBe(true);
    expect(refusedBy([{ type: "diff", from: "S_0", to: "S_1", change: "n" }])).toBe(true);
    expect(problemsOf(value([{ type: "snapshot", tag: "S_1", field: "m" }]))).toEqual([]);
    expect(problemsOf(value([{ type: "diff", from: "S_0", to: "S_1", change: "m" }]))).toEqual([]);
    expect(fieldValue({ a: undefined }, "a")).toBe("undefined");
    expect(fieldValue("line a", "a")).toBe("present");
    expect(fieldValue("line a", "zz")).toBe(null);
    const setup = {
      state: "after_intervention",
      intervention: { type: "delivery_setup", description: "Fill in the phone number" },
    };
    expect(problemsOf(value([screenshot], setup))[0]).toContain(refused);
    const rescue = {
      state: "after_intervention",
      intervention: { type: "rescue", description: "support", blocked_by: "product" },
    };
    expect(problemsOf(value([screenshot], rescue))).toEqual([]);
    const missing = { type: "diff", from: "S_0", to: "S_9", change: "m" };
    expect(problemsOf(value([missing])).some((p) => p.includes(refused))).toBe(true);
    const none = {
      ...value([{ type: "snapshot", tag: "S_1", field: "m" }]),
      probe: { ...probe, snapshots: [] },
    };
    expect(problemsOf(none).some((p) => p.includes(refused))).toBe(true);
  });

  it("does not ask a failed state-changing promise for state evidence", () => {
    const failed = { id: "C1.a", state: "failed", blocked_by: "product", evidence: [screenshot] };
    expect(problemsOf(withRecord(failed))).toEqual([]);
  });

  it("carries the shell's integrity notices into the report, first", () => {
    const result = checkReport(input({ notices: ["web has 1 file with uncommitted changes"] }));
    expect(result.ok && result.notices).toEqual(["web has 1 file with uncommitted changes"]);
  });
});

describe("product.repos", () => {
  const parse = (product: Record<string, unknown>) =>
    RehearsalSchema.safeParse({
      ...rehearsal,
      product: { name: "W", revision: "r", ...product },
    }).error?.issues.map((i) => i.message);

  it("is an alternative to product.repo, never both, and never empty", () => {
    expect(parse({ repos: { backend: "../be", web: "../web" } })).toBe(undefined);
    expect(parse({ repo: "../x", repos: { web: "../web" } })).toEqual([
      "use product.repo or product.repos, not both",
    ]);
    expect(parse({ repos: {} })).toEqual(["product.repos needs at least one repository"]);
    expect(parse({ repos: { "a/b": "../x" } })?.[0]).toContain('a single segment, with no "/"');
  });
});

describe("change in a diff evidence", () => {
  const wide = [
    snap("S_0", { a: 1, b: 1, c: 1, d: 1 }),
    snap("S_1", { a: 2, b: 2, c: 2, d: 2 }, { taken_at: "2026-12-18T08:20:00.000Z" }),
    snap("S_2", { a: 2, b: 2, c: 2, d: 2 }, { taken_at: "2026-12-18T08:30:00.000Z" }),
  ];
  const cite = (from: string, to: string) =>
    problemsOf({
      ...withEvidence([{ type: "diff", from, to, change: "wines" }]),
      probe: { ...probe, snapshots: wide, diffFile: () => true },
    });

  it("accepts the readable path the .txt prints, and ignores inherited object keys", () => {
    const wines = [
      snap("S_0", { wines: [{ id: 1, name: "Alcorta", soldout: false }] }),
      snap(
        "S_1",
        { wines: [{ id: 1, name: "Alcorta", soldout: true }] },
        { taken_at: "2026-12-18T08:20:00.000Z" },
      ),
    ];
    const labelled = { ...rehearsal, snapshot: { ...rehearsal.snapshot, label_field: "name" } };
    const cited = (change: string) =>
      problemsOf({
        ...withEvidence([{ type: "diff", from: "S_0", to: "S_1", change }]),
        rehearsal: labelled,
        probe: { ...probe, snapshots: wines, diffFile: () => true },
      });
    expect(cited("wines[id=1] (Alcorta).soldout")).toEqual([]);
    expect(cited("wines[id=1].soldout")).toEqual([]);
    const product = { name: "W", revision: "r", repos: { web: "../web" } };
    expect(repoFor({ side: "product", checkouts: product }, "constructor/x.ts")).toBe(
      "constructor/x.ts does not start with a repository of product.repos (web/…)",
    );
  });

  it("names the paths the diff does change when the cited one is not there", () => {
    expect(cite("S_0", "S_1")[0]).toContain(
      'has no change in "wines": it changes "a", "b", "c" and 1 more',
    );
    expect(cite("S_1", "S_2")[0]).toContain(
      'the diff S_1 → S_2 is empty: it proves no change in "wines"',
    );
  });
});
