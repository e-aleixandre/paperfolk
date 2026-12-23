import { describe, expect, it } from "vitest";
import { checkReport } from "../../src/core/check.js";
import { settleOrigins } from "../../src/core/origin.js";
import { type Finding, RehearsalSchema } from "../../src/core/schemas.js";
import { computeWorse } from "../../src/core/worse.js";
import { input, probe, problemsOf, rehearsal, report, screenshot } from "./base.js";
import { configured, evaluated, fails, rescue, untested, verified } from "./evaluated.js";

const live = { type: "screenshot", path: "screenshots/live.png" } as const;

function finding(id: string, origin?: "new" | "existing", extra: Partial<Finding> = {}): Finding {
  return {
    id,
    title: id,
    sheet: "C1",
    area: "product",
    severity: "friction",
    after_intervention: false,
    evidence: [{ type: "screenshot", path: "screenshots/ok.png" }],
    ...(origin && { origin: { type: origin, reason: "compared", evidence: [live] } }),
    ...extra,
  };
}
const blocker = (id: string, promise: string, origin?: "new" | "existing") =>
  finding(id, origin, { severity: "blocker", promise });

const green = [evaluated("C1", [{ id: "C1.a", record: verified }])];
const answer = (sheets: Parameters<typeof computeWorse>[1], ...findings: Finding[]) => {
  const { headline, details } = computeWorse("main@1", sheets, { findings, doubts: [] });
  return [headline, ...details];
};

describe("does this change make anything worse?", () => {
  it("says Yes with one new finding, and how many block a promise", () => {
    const red = [evaluated("C1", [{ id: "C1.a", record: fails("product") }])];
    expect(answer(green, finding("F1", "new"))).toEqual([
      "Yes: 1 new finding, and it blocks no promise",
      "New: “F1”.",
    ]);
    expect(answer(red, blocker("F1", "C1.a", "new"))).toEqual([
      "Yes: 1 new finding, and it blocks a promise",
    ]);
    const more = [finding("F2", "new"), finding("F3", "new")];
    expect(answer(green, ...more)).toEqual([
      "Yes: 2 new findings, and none blocks a promise",
      "New: “F2”, “F3”.",
    ]);
    const long = finding("F9", "new", { title: "x".repeat(120) });
    const cut = `“${"x".repeat(100)}…”`;
    expect(answer(green, ...more, long, long)[1]).toBe(`New: “F2”, “F3”, ${cut} and 1 more.`);
    expect(answer(red, blocker("F1", "C1.a", "new"), ...more)).toEqual([
      "Yes: 3 new findings, and 1 blocks a promise",
    ]);
    const two = [blocker("F1", "C1.a", "new"), blocker("F4", "C1.a", "new")];
    expect(answer(red, ...two, finding("F5"))).toEqual([
      "Yes: 2 new findings, and 2 block a promise",
      "1 finding was not checked against the live version.",
    ]);
  });

  it("does not know while a finding has no origin", () => {
    const unknown = finding("F2", undefined, { origin: { type: "unknown" } });
    expect(answer(green, finding("F1"), unknown, finding("F3", "existing"))).toEqual([
      "We don't know",
      "2 findings were not checked against the live version.",
    ]);
  });

  it("does not know while a failed or rescued promise has no blocker finding", () => {
    const sheets = [
      evaluated("C1", [
        { id: "C1.a", record: fails("product"), critical: false },
        { id: "C1.b", record: rescue },
        { id: "C1.c", record: configured },
        { id: "C1.d", record: untested, critical: false },
      ]),
      evaluated("C2", [{ id: "a", record: fails("delivery") }]),
    ];
    // A friction says the promise holds, and the same id in C2 is another promise.
    const near = [
      finding("F1", "existing", { promise: "C1.a" }),
      { ...blocker("F2", "a", "existing"), sheet: "C1" },
    ];
    expect(answer(sheets, ...near)).toEqual([
      "We don't know",
      "No blocker finding explains what went wrong in C1.a, C1.b, C2 · a.",
    ]);
    const many = evaluated(
      "C1",
      ["C1.a", "C1.b", "C1.c", "C1.d", "C1.e"].map((id) => ({ id, record: rescue })),
    );
    expect(answer([many])[1]).toContain("C1.a, C1.b, C1.c and 2 more.");
  });
});

describe("does this change make anything worse? · untested promises", () => {
  it("does not know while a critical promise is untested, and still says Yes", () => {
    const sheets = (...ids: string[]) => [
      evaluated("C1", [
        ...ids.map((id) => ({ id, record: untested })),
        { id: "C1.z", record: untested, critical: false },
      ]),
    ];
    expect(answer(sheets("C1.a"))).toEqual([
      "We don't know",
      "1 critical promise was not tested: C1.a.",
    ]);
    const many = ["C1.a", "C1.b", "C1.c", "C1.d"];
    const gap = "4 critical promises were not tested: C1.a, C1.b, C1.c and 1 more.";
    expect(answer(sheets(...many), finding("F1", "existing"))).toEqual(["We don't know", gap]);
    expect(answer(sheets(...many), finding("F1", "new"))).toEqual([
      "Yes: 1 new finding, and it blocks no promise",
      "New: “F1”.",
      gap,
    ]);
  });

  it("says No only when every finding was already live, and names what was not tested", () => {
    expect(answer(green)).toEqual([
      "No, as far as the rehearsal went",
      "The rehearsal confirmed no findings.",
    ]);
    const mixed = [
      evaluated("C1", [
        { id: "C1.a", record: fails("product") },
        { id: "C1.b", record: untested, critical: false },
      ]),
    ];
    const known = blocker("F1", "C1.a", "existing");
    expect(answer(mixed, known)).toEqual([
      "No, as far as the rehearsal went",
      "The only finding was already in the live version.",
      "1 promise was not tested.",
    ]);
    const twoUntested = evaluated("C2", [
      { id: "C2.a", record: untested, critical: false },
      { id: "C2.b", record: untested, critical: false },
    ]);
    expect(answer([twoUntested], known, finding("F2", "existing"))).toEqual([
      "No, as far as the rehearsal went",
      "All 2 findings were already in the live version.",
      "2 promises were not tested.",
    ]);
  });
});

describe("origin of a finding in report.json", () => {
  const base = { id: "F1", title: "Slow", sheet: "C1", area: "product", severity: "friction" };
  const withOrigin = (origin: unknown, baseline: unknown = { revision: "main@0", repo: "live" }) =>
    input({
      rehearsal: RehearsalSchema.parse({ ...rehearsal, baseline }),
      report: report({ findings: [{ ...base, evidence: [screenshot], origin }] }),
      probe: {
        ...probe,
        image: (path) => path === "screenshots/ok.png" || path === live.path,
        codeLines: (repo, path) => (repo === "live" && path === "src/old.ts" ? 20 : null),
      },
    });
  const known = (...evidence: unknown[]) => ({ type: "existing", reason: "Same there.", evidence });
  const at = "report.json → findings[F1].origin";

  it("accepts a screenshot of the live version or a line of the baseline checkout", () => {
    const value = withOrigin(known(live, { type: "code", ref: "src/old.ts:20" }));
    const result = checkReport(value);
    expect(result.ok && result.worse?.answer).toBe("no");
    const unsure = checkReport(withOrigin({ type: "unknown" }));
    expect(unsure.ok && unsure.worse?.answer).toBe("unknown");
  });

  it("reads code in the baseline checkout, never in the rehearsed one", () => {
    expect(problemsOf(withOrigin(known({ type: "code", ref: "src/app.ts:1" })))).toEqual([
      `${at}.evidence[0]: src/app.ts does not exist in the baseline repository`,
    ]);
    const code = known({ type: "code", ref: "web/src/old.ts:1" });
    expect(problemsOf(withOrigin(code, { revision: "main@0" }))[0]).toContain(
      "declare baseline.repo (or baseline.repos) in rehearsal.yaml to check web/src/old.ts",
    );
    expect(problemsOf(withOrigin(code, { revision: "r", repos: { api: "live" } }))[0]).toContain(
      "web/src/old.ts does not start with a repository of baseline.repos (api/…)",
    );
    expect(problemsOf(withOrigin(code, { revision: "r", repos: { web: "live" } }))).toEqual([]);
  });

  it("rejects the finding's own screenshot, an origin without proof and other evidence", () => {
    expect(problemsOf(withOrigin(known(screenshot)))).toEqual([
      `${at}.evidence[0]: screenshots/ok.png is also evidence of the rehearsed version in this report: cite a screenshot of the live version`,
    ]);
    expect(problemsOf(withOrigin(known({ ...live, path: "screenshots/no.png" })))[0]).toContain(
      `${at}.evidence[0]: screenshot screenshots/no.png does not exist`,
    );
    expect(problemsOf(withOrigin(known()))[0]).toContain("at least one piece of evidence");
    expect(problemsOf(withOrigin({ type: "new", evidence: [live] }))[0]).toContain("origin.reason");
    expect(problemsOf(withOrigin(known({ type: "snapshot", tag: "S_1" })))).toHaveLength(1);
  });

  it("needs a baseline, and one that names a single kind of checkout", () => {
    const value = { ...withOrigin({ type: "unknown" }), rehearsal };
    expect(problemsOf(value)).toEqual([
      `${at}: needs a baseline in rehearsal.yaml, which is declared before sealing: without one, remove this origin`,
    ]);
    const plain = checkReport(input());
    expect(plain.ok && plain.worse).toBe(null);
    const both = { revision: "r", repo: "x", repos: { web: "y" } };
    expect(RehearsalSchema.safeParse({ ...rehearsal, baseline: both }).error?.issues[0]).toEqual(
      expect.objectContaining({ message: "use baseline.repo or baseline.repos, not both" }),
    );
  });
});

it("a failure is explained only by a blocker of the same kind", () => {
  const cases = [
    [fails("offer"), "offer"],
    [fails("product"), "product"],
    [fails("delivery"), "delivery"],
    [rescue, "offer"],
  ] as const;
  for (const [record, kind] of cases) {
    for (const area of ["product", "offer", "delivery"] as const) {
      const sheets = [evaluated("C1", [{ id: "C1.a", record }])];
      const [headline] = answer(sheets, { ...blocker("F1", "C1.a", "existing"), area });
      const expected = area === kind ? "No, as far as the rehearsal went" : "We don't know";
      expect(headline, `${kind} explained by ${area}`).toBe(expected);
    }
  }
});

it("leaves an origin unchecked only when nothing but doubtful code backs it", () => {
  const baseline = { revision: "r", repos: { web: "../w", api: "../a" } };
  const web = { type: "code", ref: "web/x.ts:1" } as const;
  const api = { type: "code", ref: "api/z.ts:1" } as const;
  const from = (...evidence: Array<typeof web | typeof api | typeof live>): Finding => ({
    ...finding("F1"),
    origin: { type: "existing", reason: "compared", evidence },
  });
  const old = (repo: string) =>
    repo === "../w" ? "the baseline checkout of web is old" : undefined;
  const doubted = settleOrigins([from(web, web)], baseline, old);
  const reason = "Backed only by code, and the baseline checkout of web is old.";
  expect(doubted.findings[0]?.origin).toEqual({ type: "unknown", reason });
  expect(computeWorse("r", green, doubted).details).toEqual([
    "1 finding was not checked against the live version.",
    "Code evidence does not count: the baseline checkout of web is old.",
  ]);
  for (const fine of [from(web, live), from(web, api)]) {
    expect(settleOrigins([fine], baseline, old)).toEqual({ findings: [fine], doubts: [] });
  }
});
