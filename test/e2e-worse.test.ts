import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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

// A change to a product that is already live, on the compiled binary: what a
// team that has to decide a deployment reads. MenuDeck has three findings: H1
// and H2 are frictions on promises recorded as verified, H3 blocks one.

const LIVE = "screenshots/C3/live-count.png";
type Item = Record<string, unknown>;

function edit(dir: string, change: (report: { findings: Item[]; dismissed: Item[] }) => void) {
  editJson(join(dir, "report.json"), (report) =>
    change(report as unknown as { findings: Item[]; dismissed: Item[] }),
  );
}

function append(dir: string, file: string, text: string): void {
  writeFileSync(join(dir, file), `${readFileSync(join(dir, file), "utf8").trimEnd()}\n${text}`);
}

/** MenuDeck, sealed and with its snapshots, after `prepare` has edited the sealed files. */
function rehearsed(prepare: (dir: string) => void = () => undefined): string {
  const dir = fixture("menudeck");
  dropWrittenVerdicts(dir);
  prepare(dir);
  expect(paperfolk(dir, "seal").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
  copyFileSync(join(dir, "screenshots/C3/05-team-invited.png"), join(dir, LIVE));
  return dir;
}

function withBaseline(dir: string): void {
  append(dir, "rehearsal.yaml", "baseline:\n  revision: main@4c0d9f6\n  repo: ../menudeck-live\n");
  const file = join(dir, "../menudeck-live/src/team.ts");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, 'export const roles = ["owner", "manager"];\n');
}

/** The only critical promise MenuDeck leaves untested, C3.variance, made non-critical. */
function nothingCriticalUntested(dir: string): void {
  const path = join(dir, "sheets/sheet-3.yaml");
  const [before, after] = readFileSync(path, "utf8").split("id: C3.variance");
  writeFileSync(path, `${before}id: C3.variance${after?.replace("true", "false")}`);
}

const origin = (type: "new" | "existing", ...evidence: Item[]) => ({
  type,
  reason: "Repeated on the live revision.",
  evidence: evidence.length > 0 ? evidence : [{ type: "screenshot", path: LIVE }],
});
const inLiveCode = { type: "code", ref: "src/team.ts:1" };

function setOrigins(dir: string, ...origins: Array<Item | undefined>): void {
  edit(dir, ({ findings }) => {
    findings.forEach((finding, index) => {
      delete finding["origin"];
      if (origins[index] !== undefined) finding["origin"] = origins[index];
    });
  });
}

const page = (dir: string): string => {
  const run = paperfolk(dir, "report");
  expect(run.code, run.stderr).toBe(0);
  return readFileSync(join(dir, "report.html"), "utf8");
};

const question = "Does this change make anything worse?";

describe("check and report · a change to a live product", () => {
  const dir = rehearsed(withBaseline);

  it("does not know until every finding is compared, and names those that are not", () => {
    setOrigins(dir, origin("existing"));
    const check = paperfolk(dir, "check");
    expect(check.code, check.stderr).toBe(3);
    expect(check.stdout).toContain(
      `${question} We don't know.\n  origin not checked: H2, H3\n  2 findings were not checked against the live version.\n  1 critical promise was not tested: C3.variance.\n`,
    );
    expect(page(dir)).toContain('<p class="answer">We don&#39;t know</p>');
  });

  it("does not say No with a critical promise untested, even if every finding was live", () => {
    setOrigins(dir, origin("existing"), origin("existing"), origin("existing", inLiveCode));
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(3);
    expect(check.stdout).toContain(
      `${question} We don't know.\n  1 critical promise was not tested: C3.variance.\n`,
    );
    expect(page(dir)).toContain("1 critical promise was not tested: C3.variance.");
  });

  it("answers No when all of it was live already, with the same verdict and exit code", () => {
    const plain = rehearsed(nothingCriticalUntested);
    const dir = rehearsed((path) => {
      withBaseline(path);
      nothingCriticalUntested(path);
    });
    setOrigins(dir, origin("existing"), origin("existing"), origin("existing", inLiveCode));
    const check = paperfolk(dir, "check");
    expect(check.code, check.stderr).toBe(0);
    expect(check.stdout).toContain(`${question} No, as far as the rehearsal went.\n`);
    expect(check.stdout).toContain("  2 promises were not tested.\n");
    const { worse, ...rest } = json(paperfolk(dir, "check", "--json"));
    expect(worse).toMatchObject({ answer: "no", baseline: "main@4c0d9f6", new: [], unchecked: [] });
    const without = json(paperfolk(plain, "check", "--json"));
    expect(Object.keys(without)).toEqual(["ok", "exit", "sheets", "notices"]);
    expect(rest["sheets"]).toEqual(without["sheets"]);
    expect(rest["exit"]).toBe(without["exit"]);
  });

  it("answers Yes with one new finding, and shows it before Fix first", () => {
    setOrigins(dir, origin("existing"), origin("new"), origin("existing", inLiveCode));
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(3);
    const yes = "Yes: 1 new finding, and it blocks no promise";
    expect(check.stdout).toContain(`${question} ${yes}.\n  new: H2\n`);
    expect(json(paperfolk(dir, "check", "--json"))["worse"]).toEqual({
      answer: "yes",
      headline: yes,
      details: [
        "New: “The stock count is lost on reload without “Save draft””.",
        "1 critical promise was not tested: C3.variance.",
      ],
      baseline: "main@4c0d9f6",
      new: ["H2"],
      new_blockers: [],
      unchecked: [],
      unexplained: [],
      untested_critical: ["C3.variance"],
    });
    const html = page(dir);
    expect(html.indexOf(yes)).toBeGreaterThan(0);
    expect(html.indexOf(yes)).toBeLessThan(html.indexOf('id="first"'));
    expect(paperfolk(dir, "report", "--embed").code).toBe(0);
  });
});

describe("check and report · the baseline of a record", () => {
  const dir = rehearsed(withBaseline);
  const plain = rehearsed();

  it("rejects an origin that nothing backs, and a checkout inside the rehearsal", () => {
    setOrigins(dir, origin("existing", { type: "code", ref: "src/team.ts:9" }), {
      ...origin("new", { type: "screenshot", path: "screenshots/C3/nope.png" }),
    });
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      "findings[H1].origin.evidence[0]: src/team.ts:9 points past the end of src/team.ts (1 lines)",
    );
    expect(check.stderr).toContain(
      "findings[H2].origin.evidence[0]: screenshot screenshots/C3/nope",
    );
    setOrigins(plain, { type: "unknown" });
    expect(paperfolk(plain, "check").stderr).toContain("findings[H1].origin: needs a baseline");
    setOrigins(plain);
    const inner = fixture("menudeck");
    append(inner, "rehearsal.yaml", "baseline: { revision: main@1, repo: . }\n");
    writeFileSync(join(inner, "seal.json"), "{}");
    expect(paperfolk(inner, "check").stderr).toContain(
      "baseline.repo (.): cannot be the rehearsal",
    );
  });

  it("warns that the live checkout is not a git one, without its path in the report", () => {
    setOrigins(dir);
    expect(paperfolk(dir, "check").stderr).toContain(
      "notice: baseline.repo (../menudeck-live): not a git checkout",
    );
    const html = page(dir);
    expect(html).toContain("baseline repository is not a git checkout");
    expect(html).not.toContain("menudeck-live");
  });

  it("keeps coverage and compare working between a record with a baseline and one without", () => {
    setOrigins(dir, origin("new"));
    const cwd = tempDir();
    writeFileSync(
      join(cwd, "map.yaml"),
      "version: 1\nproduct: MenuDeck\ncapabilities:\n  - { id: x, domain: X, title: X, critical: false, testable: true }\n",
    );
    const both = ["--before", plain, "--after", dir];
    for (const args of [
      ["compare", ...both],
      ["compare", "--map", "map.yaml", ...both],
      ["coverage", "--map", "map.yaml", "--runs", `${plain},${dir}`],
    ]) {
      const run = paperfolk(cwd, ...args);
      expect(run.code, run.stderr).toBe(0);
    }
  });
});

describe("check · honesty", () => {
  it("shows a finding beside the verified promise it names", () => {
    const dir = rehearsed();
    const html = page(dir);
    expect(html).toContain("<b>Finding</b> The stock count is lost on reload");
    expect(html).not.toContain("make anything worse");
  });

  it("notices a complaint dismissed only in another customer's sheet", () => {
    const dir = rehearsed();
    edit(dir, ({ findings, dismissed }) => {
      const [, count] = findings;
      delete count?.["complaints"];
      dismissed.push({
        title: "Slow",
        type: "unconfirmed",
        reason: "Not seen again.",
        sheet: "C2",
        complaints: ["C3-day1#2"],
      });
    });
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(3);
    expect(check.stderr).toContain(
      "notice: complaints dismissed only in another customer's sheet: C3-day1#2 (in C2). Check that",
    );
    edit(dir, ({ dismissed }) => delete dismissed.at(-1)?.["sheet"]);
    expect(paperfolk(dir, "check").stderr).not.toContain("another customer's sheet");
  });

  it("rejects another customer's change as proof once the sheet declares its state_root", () => {
    const wrong = "accounts[id=nomad-bistro].team";
    const cheat = (dir: string) =>
      editJson(join(dir, "report.json"), (report) => {
        const sheets = report["sheets"] as Array<{ promises: Array<{ evidence: Item[] }> }>;
        const diff = sheets[0]?.promises[0]?.evidence[0];
        if (diff !== undefined) diff["change"] = wrong;
      });
    const loose = rehearsed();
    cheat(loose);
    expect(paperfolk(loose, "check").code).toBe(3);
    const rooted = rehearsed((dir) =>
      append(dir, "sheets/sheet-1.yaml", "state_root: accounts[id=lookout-tavern]\n"),
    );
    expect(paperfolk(rooted, "check").code).toBe(3);
    cheat(rooted);
    const check = paperfolk(rooted, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      `sheets[C1].promises[C1.menu].evidence[0]: "${wrong}" is not inside accounts[id=lookout-tavern], the state_root of C1`,
    );
  });

  it("refuses a state_root before sealing when the reader has no paths", () => {
    const dir = fixture("menudeck");
    append(dir, "sheets/sheet-1.yaml", "state_root: accounts[id=lookout-tavern]\n");
    const yaml = join(dir, "rehearsal.yaml");
    writeFileSync(yaml, readFileSync(yaml, "utf8").replace("format: json", "format: text"));
    const dry = paperfolk(dir, "seal", "--dry-run");
    expect(dry.code).toBe(2);
    expect(dry.stderr).toContain("sheets/sheet-1.yaml → state_root: needs snapshot.format json");
  });
});
