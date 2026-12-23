import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanTemp, json, paperfolk, tempDir } from "./helpers.js";

afterAll(cleanTemp);

// Evidence that looks right and proves something else, on the compiled binary:
// each case next to the honest one that must keep working.

type Json = Record<string, unknown>;
type Case = {
  promise?: Json;
  findings?: Json[];
  baseline?: Json;
};
const shot = (name: string) => ({ type: "screenshot", path: `screenshots/${name}.png` });
const code = (ref: string) => ({ type: "code", ref });
const verified = (...evidence: Json[]) => ({ id: "C1.a", state: "verified", evidence });
const finding = (id: string, origin?: Json, extra: Json = {}) => ({
  id,
  title: `Problem ${id}`,
  sheet: "C1",
  area: "product",
  severity: "friction",
  evidence: [shot(id)],
  ...(origin && { origin }),
  ...extra,
});
const from = (type: "new" | "existing", ...evidence: Json[]) => ({ type, reason: "r", evidence });

function rehearsal(c: Case): string {
  const dir = join(tempDir(), "rehearsal");
  for (const sub of ["sheets", "diaries", "screenshots"]) {
    mkdirSync(join(dir, sub), { recursive: true });
  }
  const write = (file: string, value: unknown) =>
    writeFileSync(join(dir, file), typeof value === "string" ? value : JSON.stringify(value));
  write("reader.mjs", 'process.stdout.write("{}");\n');
  const snapshot = {
    command: ["node", "reader.mjs"],
    read_only: true,
    read_only_how: "Reads files.",
  };
  const product = { name: "Comanda", revision: "main@0000001" };
  write("rehearsal.yaml", {
    version: 1,
    product,
    timezone: "UTC",
    snapshot,
    ...(c.baseline && { baseline: c.baseline }),
  });
  const promises = [{ id: "C1.a", text: "Sells", critical: true }];
  const roles = [{ role: "owner", device: "desktop" }];
  write("sheets/c1.yaml", {
    version: 1,
    id: "C1",
    customer: "Harbor",
    profile: "p",
    starting_point: "s",
    roles,
    promises,
    day_1: ["Sell"],
  });
  write("diaries/C1-day1.md", "## Complaints\n\nNone\n");
  for (const name of ["promise", "F1", "F2", "live"]) {
    writeFileSync(
      join(dir, `screenshots/${name}.png`),
      Buffer.from("89504e470d0a1a0a0000000d", "hex"),
    );
  }
  const sheet = { id: "C1", summary: "s", promises: [c.promise ?? verified(shot("promise"))] };
  write("report.json", { version: 1, sheets: [sheet], findings: c.findings ?? [] });
  for (const args of [["seal"], ["snapshot", "S_0"]]) {
    const run = paperfolk(dir, ...args);
    expect(run.code, run.stderr).toBe(0);
  }
  return dir;
}
const check = (c: Case) => paperfolk(rehearsal(c), "check");

describe("a baseline checkout that is not the live version", () => {
  const live = join(tempDir(), "live");
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", live, "-c", "user.name=t", "-c", "user.email=t@t", ...args], {
      encoding: "utf8",
    }).trim();
  mkdirSync(live);
  git("init", "-q");
  writeFileSync(join(live, "old.ts"), "1\n");
  writeFileSync(join(live, "empty.ts"), "");
  writeFileSync(join(live, ".gitignore"), "dist/\n");
  mkdirSync(join(live, "web"));
  writeFileSync(join(live, "web/page.ts"), "1\n");
  git("add", ".");
  git("commit", "-qm", "live");
  const commit = git("rev-parse", "--short", "HEAD");
  const compared = (revision: string, type: "new" | "existing", ...evidence: Json[]) => {
    const baseline = { revision, repo: live };
    const dir = rehearsal({ baseline, findings: [finding("F1", from(type, ...evidence))] });
    return { dir, run: paperfolk(dir, "check") };
  };

  it("cannot say No or Yes with its code, and the page agrees", () => {
    for (const type of ["new", "existing"] as const) {
      const { dir, run } = compared("main@1234567", type, code("old.ts:1"));
      expect(run.code, run.stderr).toBe(0);
      expect(run.stdout).toContain(
        "worse? We don't know.\n  origin not checked: F1\n  1 finding was not checked against the live version.\n  Code evidence does not count: the baseline checkout is not at main@1234567.\n",
      );
      expect(paperfolk(dir, "report").code).toBe(0);
      const page = readFileSync(join(dir, "report.html"), "utf8");
      expect(page).toContain('<span class="origin unknown">Not checked</span>');
      expect(page).not.toMatch(/class="origin (?:new|existing)/);
    }
  });

  it("answers at the live revision, or when a live screenshot also backs the origin", () => {
    const right = `main@${commit}`;
    expect(compared(right, "existing", code("old.ts:1")).run.stdout).toContain("worse? No,");
    expect(compared(right, "new", code("old.ts:1")).run.stdout).toContain(
      "worse? Yes: 1 new finding, and it blocks no promise.\n  new: F1\n  New: “Problem F1”.\n",
    );
    const { run } = compared("main@1234567", "existing", code("old.ts:1"), shot("live"));
    expect(run.stdout).toContain("worse? No,");
    expect(compared(right, "existing", code("empty.ts:1")).run.stderr).toContain(
      "empty.ts:1 points past the end of empty.ts (0 lines)",
    );
  });

  it("does not count a file Git ignores, which the live commit never had", () => {
    mkdirSync(join(live, "dist"), { recursive: true });
    writeFileSync(join(live, "dist/app.js"), "1\n");
    for (const type of ["new", "existing"] as const) {
      const { run } = compared(`main@${commit}`, type, code("dist/app.js:1"));
      expect(run.code, run.stderr).toBe(0);
      expect(run.stdout).toContain(
        "worse? We don't know.\n  origin not checked: F1\n  1 finding was not checked against the live version.\n  Code evidence does not count: dist/app.js is not committed in the baseline checkout.\n",
      );
    }
    const both = compared(`main@${commit}`, "existing", code("dist/app.js:1"), code("old.ts:1"));
    expect(both.run.stdout).toContain("worse? No,");
  });

  it("reads a baseline that is a folder of a checkout, or an export", () => {
    const answer = (repo: string, ref: string) => {
      const origin = from("existing", code(ref));
      return check({
        baseline: { revision: `main@${commit}`, repo },
        findings: [finding("F1", origin)],
      });
    };
    expect(answer(join(live, "web"), "page.ts:1").stdout).toContain("worse? No,");
    const copy = tempDir();
    mkdirSync(join(copy, "dist"));
    writeFileSync(join(copy, "dist/app.js"), "1\n");
    const run = answer(copy, "dist/app.js:1");
    expect(run.stdout).toContain("worse? No,");
    expect(run.stderr).toContain("not a git checkout");
  });

  it("does not count code with uncommitted or untracked files around", () => {
    const { dir, run } = compared(`main@${commit}`, "existing", code("old.ts:1"));
    expect(run.stdout).toContain("worse? No,");
    writeFileSync(join(live, "untracked.ts"), "1\n");
    const { worse } = json(paperfolk(dir, "check", "--json")) as { worse: Json };
    expect(worse).toMatchObject({ answer: "unknown", unchecked: ["F1"] });
    expect(worse["details"]).toContain(
      "Code evidence does not count: the baseline checkout has uncommitted changes.",
    );
  });
});

describe("what an origin and an explanation accept", () => {
  const baseline = { revision: "main@1234567" };

  it("rejects any screenshot of the rehearsed version, and accepts one of the live version", () => {
    for (const type of ["new", "existing"] as const) {
      for (const name of ["promise", "F2"]) {
        const findings = [finding("F1", from(type, shot(name))), finding("F2")];
        const run = check({ baseline, findings });
        expect(run.code).toBe(2);
        expect(run.stderr).toContain(
          `findings[F1].origin.evidence[0]: screenshots/${name}.png is also evidence of the rehearsed version`,
        );
      }
    }
    const run = check({ baseline, findings: [finding("F1", from("existing", shot("live")))] });
    expect(run.stdout).toContain("worse? No,");
  });

  it("asks for a blocker of the same kind as the failure", () => {
    const judged = (area: string) => {
      const extra = { area, severity: "blocker", promise: "C1.a" };
      const findings = [finding("F1", from("existing", shot("live")), extra)];
      const promise = { ...verified(shot("promise")), state: "failed", blocked_by: "offer" };
      const dir = rehearsal({ baseline, promise, findings });
      const run = paperfolk(dir, "check");
      expect(run.code, run.stderr).toBe(1);
      expect(paperfolk(dir, "report").code).toBe(0);
      const page = readFileSync(join(dir, "report.html"), "utf8");
      const first = page.slice(page.indexOf('id="first"'), page.indexOf('id="customers"'));
      return { answer: run.stdout, first };
    };
    const other = judged("delivery");
    expect(other.answer).toContain(
      "worse? We don't know.\n  No blocker finding explains what went wrong in C1.a.\n",
    );
    expect(other.first).toContain("<strong>Sells</strong>");
    expect(other.first).toContain("Not checked");
    expect(other.first).not.toContain("Problem F1");
    const same = judged("offer");
    expect(same.answer).toContain("worse? No,");
    expect(same.first).toContain("<strong>Problem F1</strong>");
    expect(same.first).toContain("Already live");
  });

  it("notices once a baseline that is the revision rehearsed", () => {
    const run = check({ baseline: { revision: "live@0000001" } });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr.match(/baseline\.revision is the revision rehearsed/g)).toHaveLength(1);
  });
});

it("a sheet that declares state_root fails like any other unknown key", () => {
  const dir = rehearsal({});
  const file = join(dir, "sheets/c1.yaml");
  const sheet = JSON.parse(readFileSync(file, "utf8")) as Json;
  writeFileSync(file, JSON.stringify({ ...sheet, state_root: "accounts[id=harbor]" }));
  const run = paperfolk(dir, "seal", "--dry-run");
  expect(run.code).toBe(2);
  expect(run.stderr).toMatch(/c1\.yaml.*state_root/);
});

it("judges two names for one checkout by their own revision, in any order", () => {
  const live = tempDir();
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", live, "-c", "user.name=t", "-c", "user.email=t@t", ...args], {
      encoding: "utf8",
    }).trim();
  git("init", "-q");
  writeFileSync(join(live, "old.ts"), "1\n");
  git("add", ".");
  git("commit", "-qm", "live");
  const revision = `web@${git("rev-parse", "--short", "HEAD")} api@1234567`;
  for (const names of [
    ["web", "api"],
    ["api", "web"],
  ]) {
    const baseline = { revision, repos: Object.fromEntries(names.map((name) => [name, live])) };
    for (const [type, sure] of [
      ["existing", "No,"],
      ["new", "Yes:"],
    ] as const) {
      const answer = (name: string) => {
        const findings = [finding("F1", from(type, code(`${name}/old.ts:1`)))];
        return check({ baseline, findings }).stdout;
      };
      expect(answer("web"), names.join()).toContain(`worse? ${sure}`);
      expect(answer("api"), names.join()).toContain("worse? We don't know.");
    }
  }
});
