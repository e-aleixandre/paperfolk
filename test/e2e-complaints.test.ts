import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

// The rule "no rehearsal closes with an unresolved complaint", on the
// compiled binary. The MenuDeck fixture lists three complaints, all cited.

const NOTICE =
  "notice: complaints in the diaries were not checked: this rehearsal was first sealed before Paperfolk 0.1.3";
const C3 = "diaries/C3-day1.md";

function snapshots(dir: string): void {
  expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
}

function rehearsed(): string {
  const dir = fixture("menudeck");
  dropWrittenVerdicts(dir);
  expect(paperfolk(dir, "seal").code).toBe(0);
  snapshots(dir);
  return dir;
}

// What 0.1.2 left on disk: no field in the seal, no citations, any diary.
function olderRecord(dir: string): void {
  editJson(join(dir, "seal.json"), (seal) => {
    expect(seal["complaints_required"]).toBe(true);
    delete seal["complaints_required"];
  });
  dropCitations(dir);
  writeFileSync(join(dir, C3), "# Day 1\n\nThe page was slow.\n");
}

type Item = { complaints?: string[] };
function dropCitations(dir: string, only?: string): void {
  editJson(join(dir, "report.json"), (report) => {
    for (const item of [...(report["findings"] as Item[]), ...(report["dismissed"] as Item[])]) {
      if (only === undefined || item.complaints?.includes(only)) delete item.complaints;
    }
  });
}

const sealOf = (dir: string) => JSON.parse(readFileSync(join(dir, "seal.json"), "utf8"));

describe("check · complaints of a new rehearsal", () => {
  it("accepts it with the verdict of its promises when each one has a destination", () => {
    const dir = rehearsed();
    const check = paperfolk(dir, "check");
    expect(check.code, check.stderr).toBe(3);
    expect(check.stdout).toContain("Complaints: 3 resolved (2 in findings, 1 dismissed)\n");
    expect(check.stderr).not.toContain("complaints");
    expect(paperfolk(dir, "report").code).toBe(0);
  });

  it("exits 2, names and quotes the one left in the diary, and report writes nothing", () => {
    const dir = rehearsed();
    dropCitations(dir, "C3-day1#2");
    const message = `complaint C3-day1#2 (“I reloaded the page halfway through the count and lost everything I had typed. - I had not pressed "…”) is not resolved: confirm it in findings or give the reason in dismissed, and add "C3-day1#2" to that item's complaints`;
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toBe(`invalid report: 1 problem(s)\n  ${C3} line 8: ${message}\n`);
    expect(json(paperfolk(dir, "check", "--json"))).toEqual({
      ok: false,
      exit: 2,
      problems: [{ where: `${C3} line 8`, message }],
    });
    expect(paperfolk(dir, "report").code).toBe(2);
    expect(existsSync(join(dir, "report.html"))).toBe(false);
  });

  it("rejects complaints under a later heading, and report writes nothing", () => {
    const dir = rehearsed();
    const path = join(dir, C3);
    const listed = readFileSync(path, "utf8");
    for (const [diary, line] of [
      [`${listed}\n## Complaints (continued)\n\n4. The total was wrong.\n`, 12],
      ["## Complaints\n\nNone\n\n## complaints\n\n1. The total was wrong.\n", 5],
    ] as const) {
      writeFileSync(path, diary);
      const check = paperfolk(dir, "check");
      expect(check.code).toBe(2);
      expect(check.stderr).toContain(
        `${C3} line ${line}: the "## Complaints" section must be last: move any other section before it`,
      );
      expect(paperfolk(dir, "report").code).toBe(2);
      expect(existsSync(join(dir, "report.html"))).toBe(false);
    }
  });
});

describe("check · files in diaries/", () => {
  it("notices a planned day without a diary, in the terminal and in report.html", () => {
    const dir = fixture("menudeck");
    dropWrittenVerdicts(dir);
    const sheet = join(dir, "sheets/sheet-3.yaml");
    const text = readFileSync(sheet, "utf8").replace(/^day_2:.*$/m, "");
    writeFileSync(sheet, `${text.trimEnd()}\nday_2:\n  - "Count again."\n`);
    expect(paperfolk(dir, "seal").code).toBe(0);
    snapshots(dir);
    const notice = "C3 has Day 2 tasks but no Day 2 diary: if that act took place, copy its diary";
    const check = paperfolk(dir, "check");
    expect(check.code, check.stderr).toBe(3);
    expect(check.stderr).toContain(`notice: ${notice}`);
    expect(paperfolk(dir, "report").code).toBe(0);
    expect(readFileSync(join(dir, "report.html"), "utf8")).toContain(notice);
  });

  it("ignores a binary .DS_Store and .gitkeep, but no other file", () => {
    const dir = rehearsed();
    writeFileSync(join(dir, "diaries/.DS_Store"), Buffer.from([0, 0, 0, 1, 66]));
    writeFileSync(join(dir, "diaries/.gitkeep"), "");
    expect(paperfolk(dir, "check").code).toBe(3);
    writeFileSync(join(dir, "diaries/.C3-day2"), "1. Hidden\n");
    expect(paperfolk(dir, "check").stderr).toContain("diaries/.C3-day2: is not a .md file");
  });

  it("reads a diary with Windows line ends and rejects one without the section", () => {
    const dir = rehearsed();
    const path = join(dir, C3);
    writeFileSync(path, readFileSync(path, "utf8").replaceAll("\n", "\r\n"));
    expect(paperfolk(dir, "check").code).toBe(3);
    writeFileSync(path, "# Day 1\n");
    expect(paperfolk(dir, "check").stderr).toContain(
      `${C3}: has no "## Complaints" section: ask that customer to add it at the end`,
    );
    rmSync(path);
    const missing = paperfolk(dir, "check");
    expect(missing.stderr).toContain("diaries/: sheet C3 was rehearsed but has no diary");
    expect(missing.stderr).toContain("cites complaint C3-day1#1, but diaries/ has no file");
  });

  it("never prints a local path or a credential that a complaint contains", () => {
    const dir = rehearsed();
    const path = join(dir, C3);
    const more = `4. See /home/alice/box/1.png\n5. It shows Bearer\n   ${"k".repeat(24)}\n`;
    writeFileSync(path, readFileSync(path, "utf8") + more);
    const { stderr } = paperfolk(dir, "check");
    expect(stderr).toContain("complaint C3-day1#4 (“See [local path]”)");
    expect(stderr).toContain("complaint C3-day1#5 (“text withheld: it looks like a credential”)");
    expect(stderr).not.toMatch(/alice|kkkk/);
  });
});

describe("seal · the first seal decides whether complaints are required", () => {
  const change = (dir: string) => writeFileSync(join(dir, "arm-a.md"), "# Another code pass\n");

  it("keeps the rule after --force", () => {
    const dir = rehearsed();
    dropCitations(dir);
    change(dir);
    expect(paperfolk(dir, "seal", "--force").code).toBe(0);
    expect(sealOf(dir)).toMatchObject({ complaints_required: true, history: [{}] });
    expect(paperfolk(dir, "check").stderr).toContain("complaint C3-day1#1");
  });

  it("does not impose it on an earlier record, which keeps its verdict", () => {
    const dir = rehearsed();
    olderRecord(dir);
    const older = paperfolk(dir, "check");
    expect(older.code).toBe(3);
    expect(older.stderr.split("\n").filter((line) => line === NOTICE)).toHaveLength(1);
    expect(older.stdout).not.toContain("Complaints:");
    expect(paperfolk(dir, "seal").stdout).toContain("still holds");
    change(dir);
    expect(paperfolk(dir, "seal", "--force").code).toBe(0);
    expect(sealOf(dir)).not.toHaveProperty("complaints_required");
    expect(paperfolk(dir, "check").code).toBe(3);
    expect(paperfolk(dir, "report").code).toBe(0);
    expect(readFileSync(join(dir, "report.html"), "utf8")).toContain(
      "complaints in the diaries were not checked",
    );
  });

  it("requires complaints when a damaged seal is replaced", () => {
    const dir = fixture("menudeck");
    writeFileSync(join(dir, "seal.json"), '{"complaints_required": false}');
    expect(paperfolk(dir, "seal").code).toBe(2);
    expect(paperfolk(dir, "seal", "--force").code).toBe(0);
    expect(sealOf(dir).complaints_required).toBe(true);
  });
});

it("coverage and compare judge each rehearsal by its own rule", () => {
  const older = rehearsed();
  const newer = rehearsed();
  olderRecord(older);
  const cwd = tempDir();
  writeFileSync(
    join(cwd, "map.yaml"),
    "version: 1\nproduct: MenuDeck\ncapabilities:\n  - { id: x, domain: X, title: X, critical: false, testable: true }\n",
  );
  const both = ["--before", older, "--after", newer];
  const runs = [
    ["coverage", "--map", "map.yaml", "--runs", `${older},${newer}`],
    ["compare", ...both],
    ["compare", "--map", "map.yaml", ...both],
  ];
  for (const args of runs) {
    const run = paperfolk(cwd, ...args);
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr.match(/complaints in the diaries were not checked/g)).toHaveLength(1);
  }
  dropCitations(newer);
  for (const args of runs) {
    const run = paperfolk(cwd, ...args);
    expect(run.code).toBe(2);
    expect(run.stderr).toContain('complaint C3-day1#3 (“"Most ordered" does not list');
  }
});
