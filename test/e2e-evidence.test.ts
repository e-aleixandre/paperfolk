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
  states?: [Json, Json];
  root?: string;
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
  for (const sub of ["sheets", "diaries", "screenshots", "state"]) {
    mkdirSync(join(dir, sub), { recursive: true });
  }
  const write = (file: string, value: unknown) =>
    writeFileSync(join(dir, file), typeof value === "string" ? value : JSON.stringify(value));
  const [before, after] = c.states ?? [{}, {}];
  write("state/S_0.json", before);
  write("state/S_1.json", after);
  write(
    "reader.mjs",
    'import { readFileSync } from "node:fs";\nprocess.stdout.write(readFileSync("state/" + process.argv[2] + ".json"));\n',
  );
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
  const promises = [
    { id: "C1.a", text: "Sells", critical: true, mutates_state: c.root !== undefined },
  ];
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
    ...(c.root && { state_root: c.root }),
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
  for (const args of [["seal"], ["snapshot", "S_0"], ["snapshot", "S_1", "--diff", "S_0"]]) {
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

describe("state of another customer", () => {
  const list = (...items: Array<[string, number]>) => ({
    accounts: items.map(([id, qty]) => ({ id, slug: id, qty })),
  });
  const field = (path: string) => verified({ type: "snapshot", tag: "S_1", field: path });
  const diff = (change: string) => verified({ type: "diff", from: "S_0", to: "S_1", change });

  it("proves nothing after a list is reordered, and the customer's own change does", () => {
    const root = "accounts[id=harbor]";
    const promise = field("accounts[1].qty");
    const before = list(["harbor", 10], ["nomad", 11]);
    const same = check({ root, promise, states: [before, list(["nomad", 11], ["harbor", 10])] });
    expect(same.code).toBe(2);
    expect(same.stderr).toContain("nothing proves the change");
    const own = check({ root, promise, states: [before, list(["nomad", 11], ["harbor", 11])] });
    expect(own.code, own.stderr).toBe(0);
  });

  it("is not reached through a key with a dot, and the customer's own such key counts", () => {
    const shops = (qty: number): Json => ({ customers: { shop: { qty: 1 }, "shop.uk": { qty } } });
    for (const change of ["customers.shop", "customers.shop.uk.qty"]) {
      const run = check({
        root: "customers.shop",
        promise: diff(change),
        states: [shops(1), shops(2)],
      });
      expect(run.code, change).toBe(2);
      expect(run.stderr).toContain("the state_root of C1");
    }
    const rate = (value: number) => ({
      accounts: [{ id: "a", slug: "harbor", "tax.rate": value }],
    });
    const promise = diff("accounts[id=a].tax.rate");
    const own = check({ root: "accounts[slug=harbor]", promise, states: [rate(1), rate(2)] });
    expect(own.code, own.stderr).toBe(0);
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
    const answer = (area: string) => {
      const extra = { area, severity: "blocker", promise: "C1.a" };
      const findings = [finding("F1", from("existing", shot("live")), extra)];
      const promise = { ...verified(shot("promise")), state: "failed", blocked_by: "offer" };
      const run = check({ baseline, promise, findings });
      expect(run.code, run.stderr).toBe(1);
      return run.stdout;
    };
    expect(answer("delivery")).toContain(
      "worse? We don't know.\n  No blocker finding explains what went wrong in C1.a.\n",
    );
    expect(answer("offer")).toContain("worse? No,");
  });

  it("notices once a baseline that is the revision rehearsed", () => {
    const run = check({ baseline: { revision: "live@0000001" } });
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr.match(/baseline\.revision is the revision rehearsed/g)).toHaveLength(1);
  });
});
