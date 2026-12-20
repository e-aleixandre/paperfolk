import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanTemp, dropWrittenVerdicts, editJson, fixture, paperfolk } from "./helpers.js";

afterAll(cleanTemp);

const TOKEN = `ghp_${"k".repeat(30)}`;
const KEY_HEADER = `${"-".repeat(5)}BEGIN OPENSSH PRIVATE KEY${"-".repeat(5)}`;

// A rehearsal that passes `check`, with its snapshots taken.
function sealedRehearsal(): string {
  const dir = fixture("tablegrid");
  dropWrittenVerdicts(dir);
  expect(paperfolk(dir, "seal").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_1b", "--diff", "S_1", "--after-intervention").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_2", "--diff", "S_1b").code).toBe(0);
  return dir;
}

function note(dir: string, text: string): void {
  editJson(join(dir, "report.json"), (report) => {
    const sheets = report["sheets"] as Array<Record<string, unknown>>;
    sheets[0] = { ...sheets[0], summary: text };
  });
}

describe("secret guard", () => {
  it("passes a clean rehearsal", () => {
    expect(paperfolk(sealedRehearsal(), "check").stdout).toContain("Report checks out");
  });

  it("blocks a token in report.json with its file and line, never the value", () => {
    const dir = sealedRehearsal();
    note(dir, `Header was Bearer ${TOKEN.slice(4)}1`);
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toMatch(/report\.json line \d+: contains a Bearer token/);
    expect(check.stderr).toContain("redact it before sharing report.html");
    const json = paperfolk(dir, "check", "--json");
    expect(json.code).toBe(2);
    expect(JSON.parse(json.stdout).problems[0].where).toMatch(/^report\.json line \d+$/);
    for (const out of [check.stdout, check.stderr, json.stdout]) {
      expect(out).not.toContain(TOKEN.slice(4));
    }
    expect(paperfolk(dir, "report").code).toBe(2);
  });

  it("sees a secret written with JSON escapes", () => {
    const dir = sealedRehearsal();
    const path = join(dir, "report.json");
    const raw = readFileSync(path, "utf8").replace(
      /"summary": "/,
      `"summary": "\\u0042earer ${TOKEN.slice(4)}1 `,
    );
    writeFileSync(path, raw);
    expect(paperfolk(dir, "check").stderr).toMatch(
      /report\.json line \d+: contains a Bearer token/,
    );
  });

  it("does not echo a secret through a JSON parse error", () => {
    const dir = sealedRehearsal();
    writeFileSync(join(dir, "report.json"), `{"summary": "${TOKEN}" oops`);
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain("report.json line 1: contains a GitHub token (ghp_)");
    expect(check.stderr).not.toContain(TOKEN);
  });
});

describe("secret guard · other files", () => {
  it("blocks secrets in every diary, cited or not", () => {
    const dir = sealedRehearsal();
    mkdirSync(join(dir, "diaries"));
    writeFileSync(join(dir, "diaries/c1-day1.md"), `fine\nmy ${TOKEN} here\n${KEY_HEADER}\n`);
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain("diaries/c1-day1.md line 2: contains a GitHub token (ghp_)");
    expect(check.stderr).toContain("diaries/c1-day1.md line 3: contains a private key");
    expect(check.stdout + check.stderr).not.toContain(TOKEN);
  });

  it("blocks secrets in every snapshot, diffs included", () => {
    const dir = sealedRehearsal();
    const path = join(dir, "snapshots/S_2.json");
    const snapshot = JSON.parse(readFileSync(path, "utf8"));
    snapshot.data.note = `Bearer ${TOKEN.slice(4)}7`;
    writeFileSync(path, `${JSON.stringify(snapshot, null, 2)}\n`);
    expect(paperfolk(dir, "check").stderr).toMatch(
      /snapshots\/S_2\.json line \d+: contains a Bearer token/,
    );
    writeFileSync(join(dir, "snapshots/diff-S_1-S_2.json"), `${TOKEN}\n`);
    expect(paperfolk(dir, "check").stderr).toContain("snapshots/diff-S_1-S_2.json line 1:");
  });

  it("withholds a file name that is a secret and flags binary files", () => {
    const dir = sealedRehearsal();
    mkdirSync(join(dir, "diaries"));
    writeFileSync(join(dir, `diaries/${TOKEN}.md`), "x");
    writeFileSync(join(dir, "diaries/bin.md"), Buffer.from([65, 0, 66]));
    const check = paperfolk(dir, "check");
    expect(check.stderr).toContain(
      "diaries/(name withheld): the file name looks like a GitHub token",
    );
    expect(check.stderr).toContain("diaries/bin.md: is not a text file");
    expect(check.stderr).not.toContain(TOKEN);
  });

  it("refuses a diary that is a symlink or lives in a symlinked folder", () => {
    const dir = sealedRehearsal();
    mkdirSync(join(dir, "diaries"));
    writeFileSync(join(dir, "elsewhere.md"), "ok");
    symlinkSync(join(dir, "elsewhere.md"), join(dir, "diaries/c1-day1.md"));
    expect(paperfolk(dir, "check").stderr).toContain("diaries/c1-day1.md is a symlink");
    renameSync(join(dir, "diaries"), join(dir, "real-diaries"));
    symlinkSync(join(dir, "real-diaries"), join(dir, "diaries"));
    expect(paperfolk(dir, "check").stderr).toContain("diaries/ is a symlink");
  });
});

describe("secret guard · every scanned file", () => {
  it("blocks secrets in diff text files, sheets, the config and any diary extension", () => {
    const dir = sealedRehearsal();
    mkdirSync(join(dir, "diaries"));
    const dirty = `ok\n${TOKEN}\n`;
    const targets = [
      "snapshots/diff-S_0-S_1.txt",
      "diaries/c1-day1.txt",
      "diaries/c1-day2",
      "sheets/C1.yaml",
      "rehearsal.yaml",
    ];
    for (const rel of targets) {
      const path = join(dir, rel);
      const before = existsSync(path) ? readFileSync(path, "utf8") : null;
      writeFileSync(path, rel.endsWith(".yaml") ? `${before ?? ""}\n# ${TOKEN}\n` : dirty);
      const check = paperfolk(dir, "check");
      expect(check.code).toBe(2);
      expect(check.stderr).toMatch(
        new RegExp(`${rel.replace(".", "\\.")} line \\d+: contains a GitHub`),
      );
      expect(check.stdout + check.stderr).not.toContain(TOKEN);
      if (before === null) rmSync(path);
      else writeFileSync(path, before);
    }
  });

  it("blocks a .yml sheet and a secret in a subfolder", () => {
    const dir = sealedRehearsal();
    writeFileSync(join(dir, "sheets/extra.yml"), `# ${TOKEN}\n: [broken`);
    const first = paperfolk(dir, "check");
    expect(first.stderr).toContain("sheets/extra.yml line 1: contains a GitHub token (ghp_)");
    expect(first.stderr).not.toContain("cannot read");
    renameSync(join(dir, "sheets/extra.yml"), join(dir, "extra.yml"));
    mkdirSync(join(dir, "diaries/week1"), { recursive: true });
    writeFileSync(join(dir, "diaries/week1/c1.log"), TOKEN);
    expect(paperfolk(dir, "check").stderr).toContain(
      "diaries/week1/c1.log line 1: contains a GitHub token (ghp_)",
    );
  });

  it("does not follow a symlinked subfolder", () => {
    const dir = sealedRehearsal();
    mkdirSync(join(dir, "diaries"));
    mkdirSync(join(dir, "outside"));
    writeFileSync(join(dir, "outside/c1.md"), TOKEN);
    symlinkSync(join(dir, "outside"), join(dir, "diaries/week1"));
    const check = paperfolk(dir, "check");
    expect(check.stderr).toContain("diaries/week1 is a symlink");
    expect(check.stderr).not.toContain("GitHub");
  });

  it("scans a large clean diary without refusing it", () => {
    const dir = sealedRehearsal();
    mkdirSync(join(dir, "diaries"));
    writeFileSync(join(dir, "diaries/huge.md"), Buffer.alloc(9 * 1024 * 1024, 97));
    expect(paperfolk(dir, "check").stdout).toContain("Report checks out");
  });
});
