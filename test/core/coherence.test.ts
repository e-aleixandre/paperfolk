import { describe, expect, it } from "vitest";
import { checkReport, type EvaluatedSheet } from "../../src/core/check.js";
import { untestedTwin } from "../../src/core/coherence.js";
import {
  input,
  manifest,
  probe,
  problemsOf,
  report,
  screenshot,
  seal,
  sheet,
  snap,
  snapshots,
} from "./base.js";

describe("checkReport · findings agree with promises", () => {
  const blocked = (severity: string, state: Record<string, unknown>, area = "product") =>
    report(
      {
        findings: [
          {
            id: "H1",
            title: "x",
            sheet: "C1",
            promise: "C1.a",
            area,
            severity,
            evidence: [screenshot],
          },
        ],
      },
      {
        promises: [
          { id: "C1.a", ...state },
          { id: "C1.b", state: "untested", reason: "x" },
        ],
      },
    );

  it("does not let a blocking finding sit on a verified or untested promise", () => {
    const verified = problemsOf(
      input({ report: blocked("blocker", { state: "verified", evidence: [screenshot] }) }),
    );
    expect(verified).toEqual([
      'report.json → findings[H1]: blocks C1.a, but that promise is "verified": a blocker requires failed or after_intervention',
    ]);
    const gap = problemsOf(
      input({ report: blocked("blocker", { state: "untested", reason: "x" }) }),
    );
    expect(gap[0]).toContain('that promise is "untested"');
    const failed = checkReport(
      input({
        report: blocked("blocker", {
          state: "failed",
          blocked_by: "product",
          evidence: [screenshot],
        }),
      }),
    );
    expect(failed.ok && failed.exit).toBe(1);
    expect(
      problemsOf(
        input({ report: blocked("friction", { state: "verified", evidence: [screenshot] }) }),
      ),
    ).toEqual([]);
  });

  it("requires a blocking finding to name the promise it blocks", () => {
    const value = report({
      findings: [
        {
          id: "H1",
          title: "x",
          sheet: "C1",
          area: "product",
          severity: "blocker",
          evidence: [screenshot],
        },
      ],
    });
    expect(problemsOf(input({ report: value }))[0]).toBe(
      "report.json → findings[0].promise: a blocker finding must say which promise it blocks",
    );
  });

  it("does not plainly ship a customer with delivery findings", () => {
    const finding = {
      id: "H1",
      title: "Missing guide",
      sheet: "C1",
      area: "delivery",
      severity: "friction",
      evidence: [screenshot],
    };
    expect(problemsOf(input({ report: report({ findings: [finding] }) }))).toEqual([
      "report.json → sheets[C1]: has delivery findings (H1): write the guidance or setup in delivery_conditions",
    ]);
    const helped = checkReport(
      input({ report: report({ findings: [finding] }, { delivery_conditions: ["Guide"] }) }),
    );
    expect(helped.ok && helped.sheets[0]?.computed.verdict).toBe("ship_with_help");
  });
});

describe("checkReport · timeline of the rehearsal", () => {
  it("refuses snapshots taken before the first seal", () => {
    const early = [snap("S_0", {}, { taken_at: "2026-12-18T07:59:59.000Z" })];
    expect(problemsOf(input({ probe: { ...probe, snapshots: early } }))).toEqual([
      "snapshots/S_0.json: taken before the first seal (2026-12-18T08:00:00.000Z): without a prior seal blindness cannot be shown; redo the rehearsal and seal first",
    ]);
    const history = [
      {
        sealed_at: "2026-12-18T07:00:00.000Z",
        files: manifest,
        changes: [],
        prior_snapshots: [],
      },
    ];
    expect(
      problemsOf(input({ seal: { ...seal, history }, probe: { ...probe, snapshots: early } })),
    ).toEqual([]);
  });

  it("requires an intervention snapshot to be owned up to in the report", () => {
    const rescued = [...snapshots, snap("S_1b", {}, { after_intervention: true })];
    expect(problemsOf(input({ probe: { ...probe, snapshots: rescued } }))).toEqual([
      "report.json: S_1b was taken AFTER_INTERVENTION, but no promise or finding is marked after_intervention",
    ]);
    const finding = {
      id: "H1",
      title: "x",
      sheet: "C1",
      area: "product",
      severity: "friction",
      after_intervention: true,
      evidence: [screenshot],
    };
    expect(
      problemsOf(
        input({ report: report({ findings: [finding] }), probe: { ...probe, snapshots: rescued } }),
      ),
    ).toEqual([]);
    const promises = [
      {
        id: "C1.a",
        state: "after_intervention",
        intervention: { type: "delivery_setup", description: "Phone" },
        evidence: [screenshot],
      },
      { id: "C1.b", state: "untested", reason: "x" },
    ];
    expect(
      problemsOf(
        input({ report: report({}, { promises }), probe: { ...probe, snapshots: rescued } }),
      ),
    ).toEqual([]);
  });

  it("warns, in the report, about a changed reader and every re-seal", () => {
    const readers = [
      snap("S_0", {}, { reader_sha256: { "snapshot.sh": "a".repeat(64) } }),
      snap("S_1", {}),
    ];
    const history = [
      {
        sealed_at: seal.sealed_at,
        files: manifest,
        changes: ["sheets/c1.yaml changed after sealing"],
        prior_snapshots: ["S_0", "S_1"],
      },
      { sealed_at: seal.sealed_at, files: manifest, changes: [], prior_snapshots: [] },
    ];
    const result = checkReport(
      input({ seal: { ...seal, history }, probe: { ...probe, snapshots: readers } }),
    );
    expect(result.ok && result.notices).toEqual([
      "the state reader changed between uncited snapshots",
      "re-sealed with S_0, S_1 already taken: sheets/c1.yaml changed after sealing",
      "re-sealed before the first snapshot",
    ]);
  });
});

describe("checkReport · comparable readers and single listings", () => {
  it("refuses a record that cites snapshots read by different readers", () => {
    const other = { reader_sha256: { "snapshot.sh": "a".repeat(64) } };
    const snapshots = [
      snap("S_0", { n: 1 }, other),
      snap("S_1", { n: 2 }, { taken_at: "2026-12-18T08:20:00.000Z" }),
      snap("S_2", { n: 3 }, { taken_at: "2026-12-18T08:30:00.000Z" }),
    ];
    const findings = [
      {
        id: "H1",
        title: "x",
        sheet: "C1",
        area: "product",
        severity: "friction",
        evidence: [{ type: "snapshot", tag: "S_2" }],
      },
    ];
    const value = input({
      report: report(
        { findings },
        {
          promises: [
            {
              id: "C1.a",
              state: "verified",
              evidence: [{ type: "diff", from: "S_0", to: "S_1" }],
            },
            { id: "C1.b", state: "untested", reason: "x" },
          ],
        },
      ),
      probe: { ...probe, snapshots, diffFile: () => true },
    });
    expect(problemsOf(value)).toEqual([
      "snapshots/: the state reader changed between cited snapshots (S_0 | S_1, S_2): diffs across different readers prove nothing; repeat the reads with the same reader",
    ]);
  });

  it("warns when untested repeats an untested promise word for word", () => {
    const value = input({
      report: report({
        untested: [
          { text: "Notifications", reason: "no channel" },
          { text: "Notifications", reason: "no channel", sheet: "C1" },
          { text: "Books a group", reason: "x", sheet: "C1" },
        ],
      }),
    });
    const result = checkReport(value);
    const notice =
      '"Notifications" is in untested and already an untested promise of C1: the report shows it once';
    expect(result.ok ? result.notices : result.problems).toEqual([notice, notice]);
    if (!result.ok) return;
    const other = { ...result.sheets[0], sheet: { ...sheet, id: "C2" } } as EvaluatedSheet;
    expect(untestedTwin({ text: "Notifications", reason: "x", sheet: "C1" }, [other])).toBe(
      undefined,
    );
  });
});

describe("checkReport · blocks and interventions keep their meaning", () => {
  const finding = (area: string, state: Record<string, unknown>) => {
    const findings = [
      {
        id: "H1",
        title: "x",
        sheet: "C1",
        promise: "C1.a",
        area,
        severity: "blocker",
        evidence: [screenshot],
      },
    ];
    const promises = [
      { id: "C1.a", ...state },
      { id: "C1.b", state: "untested", reason: "x" },
    ];
    return problemsOf(input({ report: report({ findings }, { promises }) }));
  };
  const failed = (blockedBy: string) => ({
    state: "failed",
    blocked_by: blockedBy,
    evidence: [screenshot],
  });
  const withIntervention = (intervention: Record<string, unknown>) => ({
    state: "after_intervention",
    intervention: { description: "x", ...intervention },
    evidence: [screenshot],
  });

  it("requires a product or offer block to match the promise's block", () => {
    expect(finding("product", failed("delivery"))).toEqual([
      "report.json → findings[H1]: is a product blocker, but C1.a is recorded as a delivery blocker: match the area or fix the state",
    ]);
    expect(finding("product", withIntervention({ type: "delivery_setup" }))[0]).toContain(
      "recorded as a delivery blocker",
    );
    expect(
      finding("offer", withIntervention({ type: "rescue", blocked_by: "product" }))[0],
    ).toContain("is a offer blocker");
    expect(finding("offer", withIntervention({ type: "rescue", blocked_by: "offer" }))).toEqual([]);
    expect(finding("product", failed("product"))).toEqual([]);
  });

  it("accepts a delivery block on any failed or intervened promise", () => {
    expect(finding("delivery", failed("product"))).toEqual([]);
    expect(finding("delivery", withIntervention({ type: "delivery_setup" }))).toEqual([]);
  });

  it("does not let a snapshot holding the stage manager's changes prove a verified promise", () => {
    const rescued = [
      ...snapshots,
      snap(
        "S_1b",
        { accounts: [1] },
        { taken_at: "2026-12-18T08:40:00.000Z", after_intervention: true },
      ),
    ];
    const owned = {
      id: "H9",
      title: "x",
      sheet: "C1",
      area: "product",
      severity: "friction",
      after_intervention: true,
      evidence: [screenshot],
    };
    const verified = (evidence: unknown[]) =>
      problemsOf(
        input({
          report: report(
            { findings: [owned] },
            {
              promises: [
                { id: "C1.a", state: "verified", evidence },
                { id: "C1.b", state: "untested", reason: "x" },
              ],
            },
          ),
          probe: { ...probe, snapshots: rescued, diffFile: () => true },
        }),
      );
    expect(verified([{ type: "diff", from: "S_1", to: "S_1b" }])).toEqual([
      "report.json → sheets[C1].promises[C1.a]: S_1b includes the stage manager's intervention and does not prove what the customer did: cite a diff that starts at S_1b or mark the promise after_intervention",
    ]);
    expect(verified([{ type: "snapshot", tag: "S_1b" }])).toHaveLength(1);
    expect(verified([{ type: "snapshot", tag: "S_1" }, screenshot])).toEqual([]);
  });
});

describe("a verified promise named by a finding", () => {
  it("gets one notice that lists every one of them", () => {
    const own = { title: "x", sheet: "C1", area: "product", severity: "friction" };
    const findings = [
      { ...own, id: "F1", promise: "C1.a", evidence: [screenshot] },
      { ...own, id: "F2", promise: "C1.a", evidence: [screenshot] },
      { ...own, id: "F3", promise: "C1.b", evidence: [screenshot] },
      { ...own, id: "F4", evidence: [screenshot] },
    ];
    const result = checkReport(input({ report: report({ findings }) }));
    expect(result.ok && result.notices).toEqual([
      "verified promises with a finding: C1.a (F1, F2). Read each finding beside its promise: if an essential part does not work, the promise is failed",
    ]);
  });
});
