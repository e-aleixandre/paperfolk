import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { repoState } from "../src/git.js";
import { cleanTemp, json, paperfolk, tempDir } from "./helpers.js";

afterAll(cleanTemp);

// Phase 3 on the compiled binary: validation before sealing, a product in
// two repositories, readable diffs, state-changing promises, and coverage
// of two rehearsals (one with a failure, one clean) against map.yaml.

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const READER = `#!/usr/bin/env node
const tag = process.argv[2];
const wines = [
  { id: 324141, name: "Alcorta Reserve", soldout: false, price: 12 },
  { id: 324143, name: "Otano Young Red", soldout: false, price: 9 },
];
if (tag !== "S_0") {
  wines[0].soldout = true;
  wines.splice(1, 1);
  wines.push({ id: 324150, name: "New Rioja", soldout: false, price: 15 });
}
process.stdout.write(JSON.stringify({ captured_at: new Date().toISOString(), wines }));
`;

const SHEET = `version: 1
id: C1
customer: Harbor Wine Shop
profile: Preloaded · 2 wines
starting_point: Wine list published.
roles:
  - role: sommelier
    device: desktop
promises:
  - id: C1.sell-out
    text: Mark a wine as sold out and the list reflects it.
    critical: true
    mutates_state: true
    capability: list.sell-out
  - id: C1.add
    text: Add a new wine with its price.
    critical: true
    mutates_state: true
    capability: list.add
  - id: C1.qr
    text: Share the list by QR code.
    critical: true
    capability: list.qr
day_1:
  - "The Alcorta ran out and a new Rioja arrived: bring the list up to date."
`;

const MAP = `version: 1
product: CellarList
capabilities:
  - { id: list.sell-out, domain: List, title: Mark a wine sold out, critical: true, testable: true }
  - { id: list.add, domain: List, title: Add a wine, critical: true, testable: true }
  - { id: list.qr, domain: List, title: List by QR code, critical: true, testable: true }
  - { id: list.export, domain: List, title: Export the list, critical: false, testable: true }
  - id: floor.notifications
    domain: Floor
    title: WhatsApp notifications
    critical: false
    testable: false
    untestable_reason: No WhatsApp channel in the demo.
`;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

/** A product in two checkouts: backend (an export, not git) and web (git). */
function product(base: string): string {
  mkdirSync(join(base, "backend/src"), { recursive: true });
  writeFileSync(join(base, "backend/src/wines.php"), "<?php\n// price is required\n");
  mkdirSync(join(base, "web/src"), { recursive: true });
  writeFileSync(join(base, "web/src/qr.ts"), "export const qr = 1;\n");
  git(join(base, "web"), "init", "-q");
  git(join(base, "web"), "add", ".");
  git(join(base, "web"), "commit", "-qm", "web");
  return git(join(base, "web"), "rev-parse", "--short", "HEAD");
}

function rehearsalYaml(sha: string): string {
  return `version: 1
product:
  name: CellarList
  revision: web@${sha}
  repos:
    backend: ../backend
    web: ../web
timezone: Europe/Madrid
snapshot:
  command: ["./snapshot.sh"]
  read_only: true
  read_only_how: Reads a fixed JSON; writes nothing.
  label_field: name
`;
}

const shot = { type: "screenshot", path: "screenshots/C1/list.png" };
const qr = {
  id: "C1.qr",
  state: "verified",
  evidence: [shot, { type: "code", ref: "web/src/qr.ts:1" }],
};
const sellOut = {
  id: "C1.sell-out",
  state: "verified",
  evidence: [shot, { type: "diff", from: "S_0", to: "S_1", change: "wines[id=324141].soldout" }],
};

function report(add: Record<string, unknown>, findings: unknown[] = []): string {
  return JSON.stringify({
    version: 1,
    sheets: [
      { id: "C1", summary: "Wine list.", promises: [sellOut, { id: "C1.add", ...add }, qr] },
    ],
    findings,
  });
}

const FAILED = {
  state: "failed",
  blocked_by: "product",
  evidence: [shot, { type: "code", ref: "backend/src/wines.php:2" }],
};
const FINDING = {
  id: "H1",
  title: "A new wine without a price stays hidden",
  sheet: "C1",
  promise: "C1.add",
  area: "product",
  severity: "blocker",
  evidence: [shot],
};

/** A rehearsal folder from `init`, sealed and with S_0 → S_1 taken. */
function rehearse(work: string, name: string, sha: string, keepBets: boolean): string {
  expect(paperfolk(work, "init", "--out", name).code).toBe(0);
  const dir = join(work, name);
  writeFileSync(join(dir, "rehearsal.yaml"), rehearsalYaml(sha));
  writeFileSync(join(dir, "sheets/sheet-1.yaml"), SHEET);
  writeFileSync(join(dir, "snapshot.sh"), READER, { mode: 0o755 });
  if (!keepBets) rmSync(join(dir, "bets.md"));
  mkdirSync(join(dir, "screenshots/C1"), { recursive: true });
  writeFileSync(join(dir, "screenshots/C1/list.png"), PNG);
  mkdirSync(join(dir, "diaries"));
  writeFileSync(join(dir, "diaries/C1-day1.md"), "## Complaints\n\nNone\n");
  return dir;
}

const work = tempDir();
const sha = product(work);
const dir = rehearse(work, "launch", sha, true);

describe("phase 3 · one rehearsal on the compiled binary", () => {
  it("validates before sealing without writing seal.json, and warns about template bets", () => {
    const sheet = join(dir, "sheets/sheet-1.yaml");
    writeFileSync(sheet, SHEET.replace("device: desktop", "device: phone"));
    const bad = paperfolk(dir, "seal", "--dry-run");
    expect(bad.code).toBe(2);
    expect(bad.stderr).toContain("roles[0].device");
    expect(bad.stderr).toContain('"desktop"|"tablet"|"mobile"');
    writeFileSync(sheet, SHEET);
    const dry = paperfolk(dir, "seal", "--dry-run");
    expect(dry.code).toBe(0);
    expect(dry.stdout).toContain(
      "Valid · 1 sheet(s) and rehearsal.yaml have no errors. seal.json was not written.",
    );
    expect(dry.stderr).toContain("notice: bets.md still has");
    expect(dry.stderr).toContain("notice: product.repos.backend: not a git checkout");
    expect(existsSync(join(dir, "seal.json"))).toBe(false);
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "seal", "--dry-run").stdout).toContain("still holds");
  });

  it("prints readable diffs with label_field", () => {
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    const text = readFileSync(join(dir, "snapshots/diff-S_0-S_1.txt"), "utf8");
    expect(text).toContain("~ wines[id=324141] (Alcorta Reserve).soldout: false → true\n");
    expect(text).toContain("- wines[id=324143] (Otano Young Red)\n");
    expect(text).toContain("+ wines[id=324150] (New Rioja)\n");
  });

  it("refuses a state change verified by screenshots alone, and a change not in the diff", () => {
    writeFileSync(join(dir, "report.json"), report({ state: "verified", evidence: [shot] }));
    expect(paperfolk(dir, "check").stderr).toContain(
      "changes state (mutates_state: true) and nothing proves the change",
    );
    const wrong = { type: "diff", from: "S_0", to: "S_1", change: "wines[id=999]" };
    writeFileSync(join(dir, "report.json"), report({ state: "verified", evidence: [wrong] }));
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      'has no change in "wines[id=999]": it changes "wines[id=324141].soldout"',
    );
  });

  it("resolves code in two repos and flags a dirty checkout in the report", () => {
    writeFileSync(join(dir, "report.json"), report(FAILED, [FINDING]));
    expect(paperfolk(dir, "check").code).toBe(1);
    writeFileSync(join(work, "web/src/qr.ts"), "export const qr = 2;\n");
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(1);
    expect(check.stdout).toContain('  blocks: "Add a new wine with its price." (C1.add) failed');
    expect(check.stderr).toContain("notice: product.repos.web has 1 file with uncommitted changes");
    expect(check.stderr).not.toContain("product.repos.web is at");
    expect(paperfolk(dir, "report").code).toBe(0);
    const page = readFileSync(join(dir, "report.html"), "utf8");
    expect(page).toContain("Fix first");
    expect(page).toContain("A new wine without a price stays hidden");
    expect(page).toContain("product.repos.web has 1 file with uncommitted changes");
  });
});

describe("phase 3 · coverage of two rehearsals", () => {
  it("adds a failed and a clean rehearsal up against map.yaml", () => {
    const clean = rehearse(work, "feature", sha, false);
    expect(paperfolk(clean, "seal").stderr).not.toContain("bets.md");
    expect(paperfolk(clean, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(clean, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    const add = { type: "diff", from: "S_0", to: "S_1", change: "wines[id=324150]" };
    writeFileSync(join(clean, "report.json"), report({ state: "verified", evidence: [add] }));
    expect(paperfolk(clean, "check").code).toBe(0);
    writeFileSync(join(work, "map.yaml"), MAP);

    const run = paperfolk(work, "coverage", "--map", "map.yaml", "--runs", "launch,feature");
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("CellarList · 2 rehearsal(s) · 5 capabilities (4 testable)");
    expect(run.stdout).toContain("covered:  75 % (3)");
    expect(run.stdout).toContain("verified: 50 % (2)");
    expect(run.stdout).toContain("failed:   25 % (1)");
    expect(run.stdout).toContain("untested · list.export · Export the list");
    expect(run.stderr).toContain("list.add: some rehearsals verify it and others see it fail");
    const page = readFileSync(join(work, "coverage.html"), "utf8");
    expect(page).toContain("75 % of the product covered; 50 % verified");
    expect(page).toContain('<a href="launch/report.html">launch</a>');
    expect(page).not.toMatch(/<script|https?:\/\//);

    const out = paperfolk(
      work,
      "coverage",
      "--map",
      "map.yaml",
      "--runs",
      "feature",
      "--json",
      "--out",
      "solo.html",
    );
    expect(json(out)).toMatchObject({
      ok: true,
      summary: { pct_covered: 75, pct_verified: 75, by_state: { verified: 3, failed: 0 } },
    });
    expect(existsSync(join(work, "solo.html"))).toBe(true);
  });

  it("refuses unknown capabilities, invalid rehearsals and repeated runs", () => {
    writeFileSync(join(work, "map.yaml"), MAP.replace(/ {2}- \{ id: list\.qr.*\n/, ""));
    const unknown = paperfolk(work, "coverage", "--map", "map.yaml", "--runs", "feature");
    expect(unknown.code).toBe(2);
    expect(unknown.stderr).toContain(
      'feature → C1 → C1.qr: cites capability "list.qr", which does not exist in map.yaml',
    );
    writeFileSync(join(work, "map.yaml"), MAP);
    rmSync(join(dir, "report.json"));
    const invalid = paperfolk(work, "coverage", "--map", "map.yaml", "--runs", "launch");
    expect(invalid.code).toBe(2);
    expect(invalid.stderr).toContain("launch: invalid report");
    expect(invalid.stderr).toContain("inspect it with npx paperfolk check");
    const twice = paperfolk(work, "coverage", "--map", "map.yaml", "--runs", "feature,./feature");
    expect(twice.stderr).toContain("is the same rehearsal as feature");
    expect(paperfolk(work, "coverage", "--runs", "feature").code).toBe(2);
    expect(paperfolk(work, "coverage", "--map", "nope.yaml", "--runs", "feature").stderr).toContain(
      "nope.yaml: does not exist",
    );
  });

  it("ships a map.yaml template with init --map that validates", () => {
    expect(paperfolk(work, "init", "--out", "campaign", "--map").code).toBe(0);
    const tpl = paperfolk(work, "coverage", "--map", "campaign/map.yaml", "--runs", "feature");
    expect(tpl.code).toBe(2);
    expect(tpl.stderr).toContain(
      'cites capability "list.sell-out", which does not exist in map.yaml',
    );
  });
});

describe("checkout state (src/git.ts)", () => {
  it("treats a monorepo package as git and an export inside a repo as not git", () => {
    const base = tempDir();
    mkdirSync(join(base, "mono/packages/api"), { recursive: true });
    writeFileSync(join(base, "mono/packages/api/a.ts"), "a\n");
    writeFileSync(join(base, "mono/root.ts"), "r\n");
    git(join(base, "mono"), "init", "-q");
    git(join(base, "mono"), "add", ".");
    git(join(base, "mono"), "commit", "-qm", "mono");
    const head = git(join(base, "mono"), "rev-parse", "HEAD");
    writeFileSync(join(base, "mono/root.ts"), "changed outside the package\n");
    expect(repoState(join(base, "mono/packages/api"))).toEqual({ git: true, head, dirty: 0 });
    writeFileSync(join(base, "mono/packages/api/a.ts"), "b\n");
    expect(repoState(join(base, "mono/packages/api"))).toEqual({ git: true, head, dirty: 1 });
    expect(repoState(join(base, "mono"))).toEqual({ git: true, head, dirty: 2 });
    mkdirSync(join(base, "mono/export"));
    writeFileSync(join(base, "mono/export/x.ts"), "x\n");
    expect(repoState(join(base, "mono/export"))).toEqual({ git: false });
    expect(repoState(join(base, "nope"))).toEqual({ git: false });
  });
});
