import { describe, expect, it } from "vitest";
import { checkReport, hasField } from "../../src/core/check.js";
import { parseCodeRef, repoFor } from "../../src/core/evidence.js";
import type { Rehearsal, Sheet } from "../../src/core/schemas.js";
import {
  input,
  manifest,
  probe,
  problemsOf,
  rehearsal,
  report,
  screenshot,
  seal,
  sheet,
  snap,
  snapshots,
  withEvidence,
} from "./base.js";

describe("checkReport · intact record", () => {
  it("computes the verdict and the exit code", () => {
    const result = checkReport(input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.exit).toBe(0);
    expect(result.notices).toEqual([]);
    expect(result.sheets[0]?.computed.verdict).toBe("ship");
  });

  it("accepts a written verdict that matches and warns about a re-seal", () => {
    const resealed = { ...seal, history: [{ sealed_at: seal.sealed_at, files: manifest }] };
    const result = checkReport(
      input({ seal: resealed, report: report({}, { written_verdict: "ship" }) }),
    );
    expect(result.ok && result.notices).toEqual(["re-sealed before the first snapshot"]);
  });
});

describe("checkReport · seal and files", () => {
  it("requires the seal and the report", () => {
    expect(problemsOf(input({ seal: null, report: null }))).toEqual([
      "seal.json: missing: before opening the browser, run this from the rehearsal folder: npx paperfolk seal",
      "report.json: missing: the stage manager writes it when closing the rehearsal (see SKILL.md, Phase 4)",
    ]);
    expect(problemsOf(input({ seal: null }))).toHaveLength(1);
  });

  it("rejects a malformed seal and a report that is not valid", () => {
    expect(problemsOf(input({ seal: { paperfolk_seal: 2 } })).length).toBeGreaterThan(0);
    const bad = problemsOf(input({ report: { version: 1, sheets: [{ id: "C1" }] } }));
    expect(bad.some((p) => p.startsWith("report.json → sheets[0].summary"))).toBe(true);
  });

  it("detects sheets, bets or arm-a changed after sealing", () => {
    const now = {
      "rehearsal.yaml": manifest["rehearsal.yaml"],
      "sheets/c1.yaml": "c".repeat(64),
      "arm-a.md": "d".repeat(64),
    };
    expect(problemsOf(input({ manifest: now }))).toEqual([
      "seal.json: sheets/c1.yaml changed after sealing: what was sealed is no longer what was rehearsed",
      "seal.json: arm-a.md appeared after sealing: what was sealed is no longer what was rehearsed",
    ]);
    expect(
      problemsOf(input({ manifest: { "sheets/c1.yaml": manifest["sheets/c1.yaml"] } })),
    ).toEqual([
      "seal.json: rehearsal.yaml disappeared after sealing: what was sealed is no longer what was rehearsed",
    ]);
  });
});

describe("checkReport · promise coverage", () => {
  it("requires every promise sold, and only those, once", () => {
    const promises = [
      { id: "C1.a", state: "verified", evidence: [screenshot] },
      { id: "C1.a", state: "verified", evidence: [screenshot] },
      { id: "C1.z", state: "untested", reason: "x" },
    ];
    expect(problemsOf(input({ report: report({}, { promises }) }))).toEqual([
      "report.json → sheets[C1].promises[C1.a]: duplicate promise",
      "report.json → sheets[C1].promises[C1.z]: sheets/c1.yaml does not declare this promise; promises are sold in the sheet, before sealing",
      'report.json → sheets[C1]: missing promise C1.b ("Notifications"): give it the state verified, failed, after_intervention or untested',
    ]);
  });

  it("requires every sheet, and only known ones, once", () => {
    const c1 = report().sheets[0];
    const value = { version: 1, sheets: [c1, c1, { ...c1, id: "C9" }] };
    const other: Sheet = { ...sheet, id: "C2" };
    const problems = problemsOf(
      input({
        report: value,
        sheets: [
          { file: "sheets/c1.yaml", sheet },
          { file: "sheets/c2.yaml", sheet: other },
        ],
      }),
    );
    expect(problems).toEqual([
      "report.json → sheets[C1]: duplicate sheet",
      "report.json → sheets[C9]: no sheet with that id in sheets/",
      "report.json → sheets: missing sheet C2 (sheets/c2.yaml)",
    ]);
  });
});

describe("checkReport · written verdict", () => {
  it("rejects a soft verdict with the exact reason (MenuDeck C3)", () => {
    const promises = [
      { id: "C1.a", state: "untested", reason: "stock counts in the same minute." },
      { id: "C1.b", state: "untested", reason: "no channel" },
    ];
    expect(
      problemsOf(input({ report: report({}, { promises, written_verdict: "ship_with_help" }) })),
    ).toEqual([
      'report.json → sheets[C1].written_verdict: says "ship_with_help" but the rules give "insufficient_evidence": "Books a group" (C1.a) was not tested: stock counts in the same minute. Fix the states or remove written_verdict',
    ]);
  });

  it("rejects an over-reaction and explains it with the delivery condition (TableGrid C3)", () => {
    const promises = [
      {
        id: "C1.a",
        state: "after_intervention",
        intervention: { type: "delivery_setup", description: "Fill in the phone number." },
        evidence: [screenshot],
      },
      { id: "C1.b", state: "untested", reason: "no channel" },
    ];
    const problems = problemsOf(
      input({ report: report({}, { promises, written_verdict: "do_not_ship" }) }),
    );
    expect(problems).toEqual([
      'report.json → sheets[C1].written_verdict: says "do_not_ship" but the rules give "ship_with_help": Fill in the phone number. Fix the states or remove written_verdict',
    ]);
  });

  it("explains a mismatch with no reason when the computed verdict is a clean ship", () => {
    const problems = problemsOf(input({ report: report({}, { written_verdict: "do_not_ship" }) }));
    expect(problems[0]).toContain('the rules give "ship". Fix');
  });

  it("does not compare the written verdict while the sheet has other problems", () => {
    const promises = [{ id: "C1.a", state: "verified", evidence: [screenshot] }];
    const problems = problemsOf(
      input({ report: report({}, { promises, written_verdict: "do_not_ship" }) }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("missing promise C1.b");
  });

  it("exits 1 and 3 for intact records that say no or have no basis", () => {
    const fail = [
      { id: "C1.a", state: "failed", blocked_by: "product", evidence: [screenshot] },
      { id: "C1.b", state: "untested", reason: "x" },
    ];
    const one = checkReport(input({ report: report({}, { promises: fail }) }));
    expect(one.ok && one.exit).toBe(1);
    const gap = [
      { id: "C1.a", state: "untested", reason: "x" },
      { id: "C1.b", state: "untested", reason: "x" },
    ];
    const three = checkReport(input({ report: report({}, { promises: gap }) }));
    expect(three.ok && three.exit).toBe(3);
  });
});

describe("checkReport · evidence", () => {
  it("accepts every kind of evidence that exists", () => {
    const evidence = [
      screenshot,
      { type: "code", ref: "src/app.ts:10-100" },
      { type: "snapshot", tag: "S_1" },
      { type: "snapshot", tag: "S_1", field: "summary.tables" },
      { type: "diff", from: "S_0", to: "S_1" },
      { type: "diff", from: "S_0", to: "S_1", change: "accounts[id=t].tables" },
    ];
    expect(problemsOf(withEvidence(evidence))).toEqual([]);
  });

  it("rejects evidence that cannot be verified, saying how to fix it", () => {
    const evidence = [
      { type: "screenshot", path: "screenshots/no.png" },
      { type: "code", ref: "src/app.ts:101" },
      { type: "code", ref: "src/app.ts:20-10" },
      { type: "code", ref: "src/missing.ts:1" },
      { type: "snapshot", tag: "S_9" },
      { type: "snapshot", tag: "S_1", field: "summary.chairs" },
      { type: "diff", from: "S_1", to: "S_3" },
      { type: "diff", from: "S_0", to: "S_1", change: "accounts[id=other]" },
      { type: "diff", from: "S_1", to: "S_0" },
      { type: "diff", from: "S_8", to: "S_9" },
      { type: "diff", from: "S_0", to: "S_1", change: "captured_at" },
      { type: "diff", from: "S_1", to: "S_2" },
    ];
    const at = "report.json → sheets[C1].promises[C1.a].evidence";
    expect(problemsOf(withEvidence(evidence))).toEqual([
      `${at}[0]: screenshot screenshots/no.png does not exist or is not a regular image inside the rehearsal`,
      `${at}[1]: src/app.ts:101 points past the end of src/app.ts (100 lines)`,
      `${at}[2]: the range of src/app.ts:20-10 runs backwards`,
      `${at}[3]: src/missing.ts does not exist in the repository`,
      `${at}[4]: missing snapshots/S_9.json: from the rehearsal folder, run npx paperfolk snapshot S_9`,
      `${at}[5]: snapshot S_1 does not contain "summary.chairs" (there is no "chairs")`,
      `${at}[6]: missing snapshots/S_3.json`,
      `${at}[7]: the diff S_0 → S_1 has no change in "accounts[id=other]": it changes "accounts[id=t].tables[id=1]", "summary.tables"`,
      `${at}[8]: S_1 is not earlier than S_0: a diff goes from the earlier snapshot to the later one`,
      `${at}[9]: missing snapshots/S_8.json and snapshots/S_9.json`,
      `${at}[10]: the diff S_0 → S_1 has no change in "captured_at": it changes "accounts[id=t].tables[id=1]", "summary.tables"`,
      `${at}[11]: missing snapshots/diff-S_1-S_2.txt: from the rehearsal folder, run npx paperfolk snapshot S_2 --diff S_1`,
    ]);
  });

  it("resolves [key=value] selectors in snapshot fields and explains the misses", () => {
    const at = "report.json → sheets[C1].promises[C1.a].evidence";
    const ok = [
      { type: "snapshot", tag: "S_1", field: "accounts[id=t].tables[id=1].id" },
      { type: "snapshot", tag: "S_1", field: "accounts.[id=t].tables.0" },
    ];
    expect(problemsOf(withEvidence(ok))).toEqual([]);
    const text = snap("T_1", "tables: 8");
    const withText = withEvidence([
      { type: "snapshot", tag: "T_1", field: "tables" },
      { type: "snapshot", tag: "T_1", field: "chairs" },
      { type: "snapshot", tag: "S_1", field: "accounts[id=zz]" },
    ]);
    const probeWithText = { ...withText, probe: { ...probe, snapshots: [...snapshots, text] } };
    expect(problemsOf(probeWithText)).toEqual([
      `${at}[1]: snapshot T_1 does not contain "chairs"`,
      `${at}[2]: snapshot S_1 does not contain "accounts[id=zz]" (no item matches [id=zz])`,
    ]);
  });

  it("needs product.repo to verify code references", () => {
    const noRepo: Rehearsal = { ...rehearsal, product: { name: "Comanda", revision: "main@1" } };
    const value = { ...withEvidence([{ type: "code", ref: "src/app.ts:1" }]), rehearsal: noRepo };
    expect(problemsOf(value)[0]).toContain(
      "declare product.repo (or product.repos) in rehearsal.yaml to check src/app.ts",
    );
  });

  it("resolves a prefixed path against the matching repo of product.repos", () => {
    const product = { name: "CellarList", revision: "main@1", repos: { backend: "../be" } };
    const multi: Rehearsal = { ...rehearsal, product };
    const seen: string[] = [];
    const codeLines = (repo: string, path: string) => {
      seen.push(`${repo}|${path}`);
      return path === "src/app.ts" ? 100 : null;
    };
    const value = {
      ...withEvidence([
        { type: "code", ref: "backend/src/app.ts:10" },
        { type: "code", ref: "web/src/app.ts:1" },
        { type: "code", ref: "README:1" },
      ]),
      rehearsal: multi,
      probe: { ...probe, codeLines },
    };
    const at = "report.json → sheets[C1].promises[C1.a].evidence";
    expect(problemsOf(value)).toEqual([
      `${at}[1]: web/src/app.ts does not start with a repository of product.repos (backend/…)`,
      `${at}[2]: README does not start with a repository of product.repos (backend/…)`,
    ]);
    expect(seen).toEqual(["../be|src/app.ts"]);
    expect(repoFor({ side: "product", checkouts: multi.product }, "backend/x/y.ts")).toEqual({
      name: "backend",
      repo: "../be",
      path: "x/y.ts",
    });
  });

  it("rejects a promise outcome without evidence at validation time", () => {
    const problems = problemsOf(withEvidence([]));
    expect(problems[0]).toContain("at least one piece of evidence is required");
  });
});

describe("checkReport · findings and side sections", () => {
  const finding = (extra: Record<string, unknown>) => ({
    id: "H1",
    title: "Something",
    sheet: "C1",
    area: "product",
    severity: "friction",
    evidence: [screenshot],
    ...extra,
  });

  it("accepts findings tied to a promise and side sections tied to sheets", () => {
    const value = report({
      findings: [finding({ promise: "C1.a" }), finding({ id: "H2" })],
      dismissed: [
        { title: "Cookie", type: "environment_artifact", reason: "localhost", sheet: "C1" },
      ],
      untested: [{ text: "Offline", reason: "no network" }],
    });
    expect(problemsOf(input({ report: value }))).toEqual([]);
  });

  it("rejects repeated, unknown or unproven findings and unknown sheets elsewhere", () => {
    const value = report({
      findings: [
        finding({}),
        finding({ evidence: [{ type: "screenshot", path: "screenshots/no.png" }] }),
        finding({ id: "H3", sheet: "C9" }),
        finding({ id: "H4", promise: "C1.z" }),
      ],
      dismissed: [{ title: "x", type: "false_positive", reason: "y", sheet: "C7" }],
      untested: [{ text: "x", reason: "y", sheet: "C8" }],
    });
    expect(problemsOf(input({ report: value }))).toEqual([
      "report.json → findings[H1]: duplicate finding",
      "report.json → findings[H1].evidence[0]: screenshot screenshots/no.png does not exist or is not a regular image inside the rehearsal",
      "report.json → findings[H3]: sheet C9 does not exist",
      "report.json → findings[H4]: sheet C1 does not declare promise C1.z",
      "report.json → dismissed[0]: sheet C7 does not exist",
      "report.json → untested[0]: sheet C8 does not exist",
    ]);
  });

  it("rejects a finding without evidence", () => {
    const problems = problemsOf(
      input({ report: report({ findings: [finding({ evidence: [] })] }) }),
    );
    expect(problems[0]).toBe(
      "report.json → findings[0].evidence: at least one piece of evidence is required",
    );
  });
});

describe("helpers", () => {
  it("parses code references", () => {
    expect(parseCodeRef("a/b.ts:12")).toEqual({ file: "a/b.ts", start: 12, end: 12 });
    expect(parseCodeRef("a/b.ts:12-20")).toEqual({ file: "a/b.ts", start: 12, end: 20 });
  });

  it("finds dotted fields in data and text in text snapshots", () => {
    expect(hasField({ a: { b: 0 } }, "a.b")).toBe(true);
    expect(hasField({ a: null }, "a.b")).toBe(false);
    expect(hasField({ a: 1 }, "a.b")).toBe(false);
    expect(hasField({}, "toString")).toBe(false);
    expect(hasField("tables: 8", "tables")).toBe(true);
  });
});
