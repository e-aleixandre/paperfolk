import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanTemp, fixture, paperfolk, ROOT, tempDir } from "./helpers.js";

afterAll(cleanTemp);

function withReader(script: string, extra = ""): string {
  const dir = fixture("menudeck");
  writeFileSync(join(dir, "reader.mjs"), script);
  if (extra !== "") {
    const path = join(dir, "rehearsal.yaml");
    writeFileSync(path, readFileSync(path, "utf8").replace("timeout_seconds: 20", extra));
  }
  expect(paperfolk(dir, "seal").code).toBe(0);
  return dir;
}

describe("CLI contract", () => {
  it("prints usage and rejects unknown commands, options and arguments with exit 2", () => {
    const cwd = tempDir();
    const help = paperfolk(cwd, "--help");
    expect(help.code).toBe(0);
    for (const command of ["init", "seal", "snapshot", "check", "report", "coverage", "compare"]) {
      expect(help.stdout).toContain(`npx paperfolk ${command} `);
    }
    const version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
    expect(paperfolk(cwd, "--version").stdout.trim()).toMatch(
      new RegExp(`^${version.replaceAll(".", "\\.")} \\([0-9a-f]{7,}`),
    );
    expect(paperfolk(cwd, "-v").stdout).toBe(paperfolk(cwd, "--version").stdout);
    expect(paperfolk(cwd).code).toBe(2);
    expect(paperfolk(cwd, "run").stderr).toContain("unknown command: run");
    expect(paperfolk(cwd, "check", "--nope").code).toBe(2);
    expect(paperfolk(cwd, "seal", "extra").stderr).toContain("expected no positional arguments");
    expect(paperfolk(cwd, "snapshot").stderr).toContain("expected a <tag>");
  });

  it("explains a missing rehearsal instead of crashing", () => {
    const check = paperfolk(tempDir(), "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      "rehearsal.yaml: missing: create the folder with npx paperfolk init",
    );
  });
});

describe("init safety", () => {
  it("quotes custom kit paths in the printed commands", () => {
    const init = paperfolk(tempDir(), "init", "--out", "Sam's kit");
    expect(init.code).toBe(0);
    expect(init.stdout.split("\n")).toContain(
      "  npx paperfolk seal --dry-run --dir='Sam'\\''s kit'",
    );
  });

  it("never writes into a non-empty folder without --force, and then only its templates", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "mine.txt"), "do not touch");
    const refused = paperfolk(dir, "init", "--out", ".");
    expect(refused.code).toBe(2);
    expect(refused.stderr).toContain("already contains 1 file(s); nothing was written");

    const target = join(tempDir(), "outside.yaml");
    writeFileSync(target, "original");
    symlinkSync(target, join(dir, "rehearsal.yaml"));
    expect(paperfolk(dir, "init", "--out", ".", "--force").code).toBe(0);
    expect(readFileSync(target, "utf8")).toBe("original");
    expect(readFileSync(join(dir, "rehearsal.yaml"), "utf8")).toContain("version: 1");
    expect(readFileSync(join(dir, "mine.txt"), "utf8")).toBe("do not touch");
  });

  it("refuses to write through a symlinked folder", () => {
    const real = tempDir();
    const dir = tempDir();
    symlinkSync(real, join(dir, "link"));
    expect(paperfolk(dir, "init", "--out", "link").stderr).toContain("link is a symlink");
    mkdirSync(join(dir, "kit"));
    symlinkSync(real, join(dir, "kit", "sheets"));
    expect(paperfolk(dir, "init", "--out", "kit", "--force").stderr).toContain(
      "kit/sheets is a symlink",
    );
  });
});

describe("seal validation", () => {
  it("lists every problem of rehearsal.yaml and every sheet at once", () => {
    const dir = fixture("menudeck");
    writeFileSync(join(dir, "sheets/sheet-2.yaml"), "version: 1\nid: C1\ncustomer: x\n");
    writeFileSync(join(dir, "sheets/sheet-4.yaml"), "a: [\n");
    const rehearsal = join(dir, "rehearsal.yaml");
    writeFileSync(
      rehearsal,
      readFileSync(rehearsal, "utf8").replace("read_only: true", "read_only: false"),
    );
    const seal = paperfolk(dir, "seal");
    expect(seal.code).toBe(2);
    expect(seal.stderr).toContain(
      "rehearsal.yaml → snapshot.read_only: the state reader must be read-only",
    );
    expect(seal.stderr).toContain("sheets/sheet-2.yaml → profile");
    expect(seal.stderr).toContain("sheets/sheet-4.yaml: cannot read");
  });

  it("rejects duplicated sheet ids and symlinked sheets", () => {
    const dir = fixture("menudeck");
    writeFileSync(join(dir, "sheets/sheet-9.yaml"), readFileSync(join(dir, "sheets/sheet-1.yaml")));
    expect(paperfolk(dir, "seal").stderr).toContain(
      "sheets/sheet-9.yaml: repeats id C1 from sheets/sheet-1.yaml",
    );
    const other = fixture("menudeck");
    const outside = join(tempDir(), "s.yaml");
    writeFileSync(outside, readFileSync(join(other, "sheets/sheet-1.yaml")));
    symlinkSync(outside, join(other, "sheets/sheet-0.yaml"));
    expect(paperfolk(other, "seal").stderr).toContain("sheets/sheet-0.yaml is a symlink");
  });
});

describe("snapshot reader", () => {
  it("rejects unsafe tags and existing snapshots", () => {
    const dir = fixture("menudeck");
    expect(paperfolk(dir, "snapshot", "../S_0").stderr).toContain("tag like S_0");
    expect(paperfolk(dir, "snapshot", "S-1").stderr).toContain('(no "-")');
    expect(paperfolk(dir, "snapshot", "S_0", "--diff", "S_0").code).toBe(2);
    expect(paperfolk(dir, "snapshot", "S_0").stderr).toContain(
      "no seal.json: seal the sheets before the first snapshot. From the rehearsal folder, run npx paperfolk seal",
    );
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").stderr).toContain("already exists; use another tag");
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_9").stderr).toContain(
      "snapshots/S_9.json does not exist",
    );
  });

  it("fails clearly when the reader fails, prints nothing or prints invalid JSON", () => {
    const failing = withReader('console.error("psql: connection refused"); process.exit(3);\n');
    const failed = paperfolk(failing, "snapshot", "S_0");
    expect(failed.code).toBe(2);
    expect(failed.stderr).toContain("the state reader exited with code 3");
    expect(failed.stderr).toContain("psql: connection refused");
    expect(paperfolk(withReader(""), "snapshot", "S_0").stderr).toContain(
      "the state reader printed nothing",
    );
    expect(
      paperfolk(withReader('process.stdout.write("{no");\n'), "snapshot", "S_0").stderr,
    ).toContain("did not print valid JSON");
  });

  it("kills a reader that exceeds its timeout", () => {
    const slow = withReader("setTimeout(() => {}, 60_000);\n", "timeout_seconds: 1");
    const started = Date.now();
    const run = paperfolk(slow, "snapshot", "S_0");
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("the state reader timed out after 1 s and was stopped");
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("explains a reader program that does not exist", () => {
    const dir = fixture("menudeck");
    const path = join(dir, "rehearsal.yaml");
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace('["node", "reader.mjs"]', '["./does-not-exist.sh"]'),
    );
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").stderr).toContain(
      "cannot run ./does-not-exist.sh (ENOENT)",
    );
  });

  it("stores text snapshots and diffs them by line", () => {
    const dir = withReader(
      'const n = process.argv[2] === "S_0" ? 2 : 3;\nprocess.stdout.write("tables: " + n + "\\nfloor plans: 1\\n");\n',
    );
    const path = join(dir, "rehearsal.yaml");
    writeFileSync(path, readFileSync(path, "utf8").replace("format: json", "format: text"));
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    const diff = paperfolk(dir, "snapshot", "S_1", "--diff", "S_0");
    expect(diff.stdout).toContain("1 added · 1 removed · 0 changed");
    expect(readFileSync(join(dir, "snapshots/diff-S_0-S_1.txt"), "utf8")).toContain(
      '- line 1 = "tables: 2"',
    );
  });
});

describe("evidence the checker does not take on trust", () => {
  it("refuses a product repo inside the rehearsal and a fake image", () => {
    const dir = fixture("menudeck");
    const path = join(dir, "rehearsal.yaml");
    const original = readFileSync(path, "utf8");
    writeFileSync(path, original.replace("repo: ../menudeck-repo", "repo: ."));
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "check").stderr).toContain(
      "product.repo (.): cannot be the rehearsal folder",
    );
    const json = paperfolk(dir, "check", "--json");
    expect(json.code).toBe(2);
    expect(JSON.parse(json.stdout)).toMatchObject({ ok: false, exit: 2 });
    writeFileSync(path, original);
    expect(paperfolk(dir, "seal", "--force").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    writeFileSync(join(dir, "screenshots/C2/05-team.png"), "not an image");
    expect(paperfolk(dir, "check").stderr).toContain(
      "screenshots/C2/05-team.png does not exist or is not a regular image",
    );
  });

  it("recomputes a missing diff between two existing snapshots", () => {
    const dir = fixture("menudeck");
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1").code).toBe(0);
    expect(paperfolk(dir, "check").stderr).toContain(
      "missing snapshots/diff-S_0-S_1.txt: from the rehearsal folder, run npx paperfolk snapshot S_1 --diff S_0",
    );
    const again = paperfolk(dir, "snapshot", "S_1", "--diff", "S_0");
    expect(again.stdout).toContain(
      "snapshots/S_1.json already existed: only the diff is recomputed",
    );
    expect(paperfolk(dir, "snapshot", "S_0", "--diff", "S_1").stderr).toContain(
      "S_1 is not earlier than S_0",
    );
    expect(paperfolk(dir, "check").stderr).toContain("written_verdict");
    expect(paperfolk(dir, "report", "--out", "report.json").stderr).toContain(
      "--out must be an .html file",
    );
  });
});
