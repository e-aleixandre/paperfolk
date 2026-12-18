import { describe, expect, it } from "vitest";
import type { EvaluatedSheet } from "../../src/core/check.js";
import { type ReportModel, renderReport } from "../../src/core/report-html.js";
import type { Report, Seal } from "../../src/core/schemas.js";
import { rehearsal } from "./base.js";
import { evaluated, fails, untested, verified } from "./evaluated.js";

// The executive top of the report: "Fix first", reasons by level, and
// secondary detail folded with native <details> (no script).

const seal: Seal = {
  paperfolk_seal: 1,
  sealed_at: "2026-12-18T08:00:00.000Z",
  files: {},
  history: [],
};
const screenshot = { type: "screenshot", path: "screenshots/ok.png" } as const;

function render(sheets: EvaluatedSheet[], extra: Partial<Report> = {}): string {
  const report: Report = {
    version: 1,
    sheets: sheets.map((f) => f.report),
    findings: [],
    dismissed: [],
    untested: [],
    ...extra,
  };
  const model: ReportModel = {
    rehearsal,
    seal,
    report,
    sheets,
    notices: [],
    base: "",
    version: "2",
  };
  return renderReport(model);
}

const friction = (id: string): Report["findings"][number] => ({
  id,
  title: `Costs effort ${id}`,
  sheet: "C1",
  area: "product",
  severity: "friction",
  after_intervention: false,
  evidence: [screenshot],
});

describe("Fix first", () => {
  it("shows at most five items, worst first, and points to the rest", () => {
    const lines = ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({
      id,
      record: fails("product"),
    }));
    const page = render([evaluated("C1", [...lines, { id: "h", record: untested }])]);
    const top = page.slice(page.indexOf('class="first"'), page.indexOf('id="customers"'));
    expect(top.match(/<li>/g)).toHaveLength(5);
    expect(top).toContain(
      '<span class="lvl do_not_ship">Blocks</span><span><strong>Promise a</strong><small>C1 · Product · a</small>',
    );
    expect(top).toContain('And 3 more in <a href="#customers">the customer files</a>.');
    expect(page.indexOf("Fix first")).toBeLessThan(page.indexOf('id="customers"'));
  });

  it("says plainly when nothing blocks", () => {
    const page = render([evaluated("C1", [{ id: "a", record: verified }])]);
    expect(page).toContain("Nothing blocks shipping as far as the rehearsal went.");
    expect(page).not.toContain('class="more"');
  });

  it("labels the deciding reasons apart from the secondary ones", () => {
    const blocked = render([
      evaluated("C1", [
        { id: "a", record: fails("offer") },
        { id: "b", record: untested },
      ]),
    ]);
    expect(blocked).toContain(
      '<p class="level">Decides</p><ul class="reasons"><li>&quot;Promise a&quot; (a) failed',
    );
    expect(blocked).toContain('<p class="level">Also, not enough evidence</p>');
    const noBase = render([evaluated("C1", [{ id: "b", record: untested }])]);
    expect(noBase).toContain(
      '<p class="level">Decides</p><ul class="reasons"><li>&quot;Promise b&quot; (b) was not tested',
    );
    expect(noBase).toContain(
      '<span class="lvl insufficient_evidence">Insufficient evidence</span><span><strong>Not tested: Promise b</strong><small>C1 · b</small>',
    );
  });
});

describe("folded detail", () => {
  it("folds frictions and dismissed candidates under <details>, keeping blocks in view", () => {
    const page = render([evaluated("C1", [{ id: "a", record: verified }])], {
      findings: [friction("H1"), friction("H2")],
      dismissed: [{ title: "Cookie", type: "environment_artifact", reason: "localhost" }],
    });
    expect(page).toContain("Confirmed findings · 0 blockers");
    expect(page).toContain("No finding blocks a promise.");
    expect(page).toContain(
      '<details class="folded"><summary>2 frictions (they cost effort, but the promise is kept)</summary>',
    );
    expect(page).toContain(
      '<details class="folded"><summary>1 dismissed candidate (they do not raise the verdict)</summary>',
    );
    expect(page).not.toMatch(/<script/);
  });

  it("has nothing to fold when every finding blocks", () => {
    const blocker = { ...friction("H1"), severity: "blocker" as const, promise: "a" };
    const page = render([evaluated("C1", [{ id: "a", record: fails("product") }])], {
      findings: [blocker],
    });
    expect(page).toContain("Confirmed findings · 1 blocker");
    expect(page).not.toContain("friction");
  });

  it("lists an untested promise once even if untested repeats it", () => {
    const page = render([evaluated("C1", [{ id: "a", record: untested }])], {
      untested: [
        { text: "Promise a", reason: "no channel", sheet: "C1" },
        { text: "Offline mode", reason: "no network" },
      ],
    });
    expect(page.match(/<strong>Promise a<\/strong>/g)).toHaveLength(1);
    expect(page).toContain("<strong>Offline mode</strong>");
  });
});

describe("the customer directory", () => {
  it("opens the first worst verdict and preserves every other customer's file", () => {
    const page = render([
      evaluated("C1", [{ id: "accept", record: verified }]),
      evaluated("C2", [{ id: "pending", record: untested }]),
      evaluated("C3", [{ id: "broken", record: fails("offer") }]),
      evaluated("C4", [{ id: "blocked", record: fails("product") }]),
    ]);
    expect(page).toContain('role="radiogroup" aria-labelledby="directory-title"');
    expect(page.match(/type="radio" name="customer"/g)).toHaveLength(4);
    expect(page.match(/aria-controls="file-\d+" checked/g)).toEqual([
      'aria-controls="file-2" checked',
    ]);
    for (const [i, id] of ["accept", "pending", "broken", "blocked"].entries()) {
      expect(page).toContain(`<label class="person" for="case-${i}">`);
      const file = page
        .split(`class="file" id="file-${i}">`)[1]
        ?.split("</section></div></div>")[0];
      expect(file).toContain(`Promises sold · C${i + 1}`);
      expect(file).toContain(`Promise ${id}`);
    }
  });
});
