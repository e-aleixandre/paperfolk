import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  cleanTemp,
  dropWrittenVerdicts,
  editJson,
  fixture,
  json,
  paperfolk,
  tempDir,
} from "./helpers.js";

afterAll(cleanTemp);

// paperfolk compare on the compiled binary: two MenuDeck rehearsals, the
// second one with C2.team failing, in both modes.

const MAP = `version: 1
product: MenuDeck
capabilities:
  - { id: team.invite, domain: Team, title: Invite the floor team, critical: true, testable: true }
  - { id: menu.sold-out, domain: Menu, title: Mark a dish sold out, critical: true, testable: true }
  - { id: menu.pdf, domain: Menu, title: Import a PDF menu, critical: false, testable: true }
`;

function rehearsed(regress: boolean, product = "MenuDeck"): string {
  const dir = fixture("menudeck");
  const yaml = join(dir, "rehearsal.yaml");
  writeFileSync(yaml, readFileSync(yaml, "utf8").replace("name: MenuDeck", `name: ${product}`));
  const sheet = join(dir, "sheets/sheet-2.yaml");
  const text = readFileSync(sheet, "utf8")
    .replace("  - id: C2.team\n", "  - id: C2.team\n    capability: team.invite\n")
    .replace("  - id: C2.sold-out\n", "  - id: C2.sold-out\n    capability: menu.sold-out\n");
  writeFileSync(sheet, text);
  expect(paperfolk(dir, "seal").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
  dropWrittenVerdicts(dir);
  if (regress) {
    editJson(join(dir, "report.json"), (report) => {
      const sheets = report["sheets"] as Array<{ id: string; promises: Array<{ id: string }> }>;
      const promises = sheets.find((s) => s.id === "C2")?.promises ?? [];
      const at = promises.findIndex((p) => p.id === "C2.team");
      promises[at] = {
        id: "C2.team",
        state: "failed",
        blocked_by: "product",
        evidence: [{ type: "screenshot", path: "screenshots/C2/05-team.png" }],
      } as unknown as { id: string };
    });
  }
  return dir;
}

const base = tempDir();
const before = rehearsed(false);
const after = rehearsed(true);

describe("compare · rehearsal mode", () => {
  it("exits 1 on a regression and writes compare.html with --out", () => {
    const out = join(base, "compare.html");
    const run = paperfolk(base, "compare", "--before", before, "--after", after, "--out", out);
    expect(run.code).toBe(1);
    expect(run.stdout).toContain("sheet C2: ship → do_not_ship (regressed)");
    expect(run.stdout).toContain("regressed: 1");
    expect(run.stdout).toContain("2 regression(s).");
    const page = readFileSync(out, "utf8");
    expect(page).toContain("2 regressions since the earlier run");
    expect(page).not.toMatch(/<script|https?:\/\//);
    expect(run.stderr).toContain("notice: both runs: ");
    expect(page).toContain("both runs: ");
  });

  it("exits 0 when it only got better, and prints JSON", () => {
    const run = paperfolk(base, "compare", "--before", after, "--after", before, "--json");
    expect(run.code).toBe(0);
    expect(json(run)).toMatchObject({
      ok: true,
      kind: "rehearsal",
      regressions: 0,
      promise_counts: { fixed: 1 },
    });
    expect(existsSync(join(base, "compare.html"))).toBe(true);
    expect(run.stdout).not.toContain("compare.html");
  });

  it("exits 2 on a folder that does not pass check, the same folder twice or a bad --out", () => {
    const broken = join(base, "broken");
    expect(paperfolk(base, "compare", "--before", broken, "--after", after).stderr).toContain(
      "does not exist",
    );
    const same = paperfolk(base, "compare", "--before", before, "--after", before);
    expect(same.code).toBe(2);
    expect(same.stderr).toContain("are the same folder");
    const other = rehearsed(false, "OtherDeck");
    const mismatch = paperfolk(base, "compare", "--before", before, "--after", other);
    expect(mismatch.code).toBe(2);
    expect(mismatch.stderr).toContain('is of "MenuDeck"');
    expect(mismatch.stderr).toContain('of "OtherDeck": a comparison needs the same product');
    const bad = paperfolk(base, "compare", "--before", before, "--after", after, "--out", "x.txt");
    expect(bad.stderr).toContain("--out must be an .html file");
    editJson(join(after, "report.json"), (report) => {
      report["sheets"] = [];
    });
    const invalid = paperfolk(base, "compare", "--before", before, "--after", after);
    expect(invalid.code).toBe(2);
    expect(invalid.stderr).toContain("invalid report");
    const noSeal = fixture("menudeck");
    const unsealed = paperfolk(base, "compare", "--before", before, "--after", noSeal);
    expect(unsealed.code).toBe(2);
    expect(unsealed.stderr).toContain("invalid report");
    const empty = paperfolk(base, "compare", "--before", before, "--after", tempDir());
    expect(empty.stderr).toContain("does not pass paperfolk check");
    expect(paperfolk(base, "compare", "--before", before).code).toBe(2);
    expect(paperfolk(base, "compare", "--before", before, "--after", after, "x").code).toBe(2);
  });
});

const cmp = (...args: string[]) => paperfolk(base, "compare", "--map", "map.yaml", ...args);

describe("compare · coverage mode", () => {
  const regressed = rehearsed(true);
  writeFileSync(join(base, "map.yaml"), MAP);

  it("classifies capabilities between two sets of runs", () => {
    const run = cmp("--before", before, "--after", regressed);
    expect(run.code).toBe(1);
    expect(run.stdout).toContain("regressed · team.invite · verified → failed");
    expect(run.stdout).toContain("still passing: 1");
    const out = join(base, "cmp-cov.html");
    const same = cmp("--before", `${regressed},`, "--after", before, "--out", out, "--json");
    expect(same.code).toBe(0);
    expect(json(same)).toMatchObject({
      kind: "coverage",
      regressions: 0,
      capability_counts: { fixed: 1 },
    });
    expect(readFileSync(out, "utf8")).toContain("Coverage comparison");
  });

  it("exits 2 for a missing map, a run that does not exist or repeated runs", () => {
    const missing = paperfolk(
      base,
      "compare",
      "--map",
      "nope.yaml",
      "--before",
      before,
      "--after",
      after,
    );
    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain("nope.yaml: does not exist");
    const ghost = cmp("--before", join(base, "ghost"), "--after", before);
    expect(ghost.stderr).toContain("does not exist");
    const twice = cmp("--before", `${before},${before}`, "--after", regressed);
    expect(twice.stderr).toContain("is the same rehearsal");
    const sets = cmp("--before", `${before},${regressed}`, "--after", `${regressed}/,${before}`);
    expect(sets.code).toBe(2);
    expect(sets.stderr).toContain("are the same folder");
    const sheetless = cmp("--before", "", "--after", regressed);
    expect(sheetless.code).toBe(2);
  });
});
