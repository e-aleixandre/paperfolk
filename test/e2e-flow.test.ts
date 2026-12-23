import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanTemp, dropWrittenVerdicts, fixture, json, paperfolk, tempDir } from "./helpers.js";

afterAll(cleanTemp);

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

// A read-only reader for the init kit: prints a JSON state that depends on
// the tag, as a real `psql … READ ONLY` script would.
const READER = `#!/usr/bin/env node
const tag = process.argv[2];
const bookings = [{ id: 31, status: "booked", people: 4 }];
if (tag !== "S_0") bookings.push({ id: 32, status: "booked", people: 10 });
process.stdout.write(JSON.stringify({ captured_at: new Date().toISOString(), accounts: [{ id: "harbor-tavern", bookings }] }));
`;

const REPORT_FOR_KIT = {
  version: 1,
  sheets: [
    {
      id: "C1",
      summary: "Everything critical works; the group of 10 needed the phone on the public page.",
      promises: [
        {
          id: "C1.group-booking",
          state: "after_intervention",
          intervention: {
            type: "delivery_setup",
            description: "Fill in the venue phone number.",
          },
          evidence: [
            { type: "screenshot", path: "screenshots/C1/group.png" },
            {
              type: "diff",
              from: "S_0",
              to: "S_1",
              change: "accounts[id=harbor-tavern].bookings",
            },
          ],
        },
        {
          id: "C1.allergies",
          state: "verified",
          evidence: [{ type: "snapshot", tag: "S_1", field: "accounts" }],
        },
        {
          id: "C1.seat-from-mobile",
          state: "verified",
          evidence: [{ type: "screenshot", path: "screenshots/C1/group.png" }],
        },
        {
          id: "C1.notifications",
          state: "untested",
          reason: "No messaging channel at the venue.",
        },
      ],
      written_verdict: "ship_with_help",
    },
  ],
};

describe("init → seal → snapshot --diff → check → report on the compiled binary", () => {
  it("runs the five commands end to end from an empty folder", () => {
    const work = tempDir();
    const init = paperfolk(work, "init");
    expect(init.code).toBe(0);
    expect(init.stdout.match(/^ {2}npx paperfolk .+$/gm)).toEqual([
      "  npx paperfolk seal --dry-run --dir=paperfolk-rehearsal",
      "  npx paperfolk seal --dir=paperfolk-rehearsal",
    ]);
    const dir = join(work, "paperfolk-rehearsal");
    for (const file of [
      "rehearsal.yaml",
      "sheets/sheet-1.yaml",
      "snapshot.example.sh",
      "bets.md",
      "SKILL.md",
    ]) {
      expect(existsSync(join(dir, file)), file).toBe(true);
    }
    const skill = readFileSync(join(dir, "SKILL.md"), "utf8");
    const [intro, phases] = skill.split("## Phase 0");
    const phaseZero = phases?.split("## Phase 1")[0]?.replace(/\s+/g, " ");
    expect(intro).toContain("`npx paperfolk seal --dry-run`");
    expect(phaseZero).toContain(
      "If you were given a new kit (`rehearsal.yaml` but no `seal.json` or `report.json`), or are resuming this same unfinished rehearsal, continue in that folder without running `init`.",
    );
    expect(phaseZero).toContain(
      "For any other rehearsal, create a new folder: `npx paperfolk init`, or `npx paperfolk init --out <new-folder>` if `paperfolk-rehearsal/` already exists.",
    );
    expect(phaseZero).toContain(
      "Never reuse a finished rehearsal's folder or run `init --force` on it.",
    );
    expect(skill).toContain("Phase 4 · Skeptical triage");

    writeFileSync(join(dir, "snapshot.sh"), READER, { mode: 0o755 });
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    const s1 = paperfolk(dir, "snapshot", "S_1", "--diff", "S_0");
    expect(s1.code).toBe(0);
    expect(s1.stdout).toContain("1 added · 0 removed · 0 changed");
    expect(readFileSync(join(dir, "snapshots/diff-S_0-S_1.txt"), "utf8")).toContain(
      "+ accounts[id=harbor-tavern].bookings[id=32] = {3 fields}",
    );

    writeFileSync(join(dir, "report.json"), JSON.stringify(REPORT_FOR_KIT));
    expect(paperfolk(dir, "check").stderr).toContain(
      "screenshot screenshots/C1/group.png does not exist or is not a regular image",
    );
    mkdirSync(join(dir, "screenshots/C1"), { recursive: true });
    writeFileSync(join(dir, "screenshots/C1/group.png"), PNG);
    mkdirSync(join(dir, "diaries"));
    writeFileSync(join(dir, "diaries/C1-day1.md"), "## Complaints\n\nNone\n");

    const check = paperfolk(dir, "check");
    expect(check.code).toBe(0);
    expect(check.stdout).toContain("C1 · Harbor Tavern: ship_with_help");
    expect(check.stdout).toContain("Complaints: none listed (1 diary)");
    expect(check.stdout).toContain("Next: npx paperfolk report --dir=.");
    expect(json(paperfolk(dir, "check", "--json"))).toMatchObject({
      ok: true,
      exit: 0,
      sheets: [
        {
          id: "C1",
          verdict: "ship_with_help",
          conditions: ["Fill in the venue phone number."],
        },
      ],
    });

    const report = paperfolk(dir, "report");
    expect(report.code).toBe(0);
    const page = readFileSync(join(dir, "report.html"), "utf8");
    expect(page).toContain("Ready to ship to 1 customer; 1 needs help with delivery");
    expect(page).toContain('href="screenshots/C1/group.png"');

    const out = join(work, "published", "report.html");
    mkdirSync(join(work, "published"));
    expect(
      paperfolk(work, "report", "--dir", "paperfolk-rehearsal", "--out", "published/report.html")
        .code,
    ).toBe(0);
    expect(readFileSync(out, "utf8")).toContain(
      'href="../paperfolk-rehearsal/screenshots/C1/group.png"',
    );
  });
});

describe("TableGrid fixture: rescue, delivery setup and the over-reaction", () => {
  const dir = fixture("tablegrid");

  it("seals and takes S_0 → S_1 → S_1b (AFTER_INTERVENTION) → S_2", () => {
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    const rescue = paperfolk(dir, "snapshot", "S_1b", "--diff", "S_1", "--after-intervention");
    expect(rescue.stdout).toContain("snapshots/S_1b.json · AFTER_INTERVENTION");
    const meta = JSON.parse(readFileSync(join(dir, "snapshots/S_1b.json"), "utf8"));
    expect(meta).toMatchObject({
      tag: "S_1b",
      after_intervention: true,
      marker: "AFTER_INTERVENTION",
    });
    expect(
      JSON.parse(readFileSync(join(dir, "snapshots/diff-S_1-S_1b.json"), "utf8"))
        .after_intervention,
    ).toBe(true);
    expect(paperfolk(dir, "snapshot", "S_2", "--diff", "S_1b").code).toBe(0);
  });

  it("rejects the written do_not_ship for C3 with the exact reason", () => {
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      `sheets[C3].written_verdict: says "do_not_ship" but the rules give "ship_with_help": Fill in the restaurant's phone number under Public page before shipping`,
    );
    expect(json(paperfolk(dir, "check", "--json"))).toMatchObject({ ok: false, exit: 2 });
    const report = paperfolk(dir, "report");
    expect(report.code).toBe(2);
    expect(report.stderr).toContain("will not render an invalid report");
    expect(existsSync(join(dir, "report.html"))).toBe(false);
  });

  it("computes do_not_ship for the rescued C1 and ship_with_help for C3", () => {
    dropWrittenVerdicts(dir);
    const check = paperfolk(dir, "check", "--json");
    expect(check.code).toBe(1);
    expect(json(check)).toMatchObject({
      exit: 1,
      sheets: [
        { id: "C1", verdict: "do_not_ship" },
        { id: "C3", verdict: "ship_with_help" },
      ],
    });
    expect(paperfolk(dir, "report").code).toBe(0);
    const page = readFileSync(join(dir, "report.html"), "utf8");
    expect(page).toContain("Do not ship to 1 of 2 customers yet");
    expect(page).toContain("AFTER INTERVENTION");
    expect(page).toContain("Untested");
  });

  it("detects an Arm A edited after sealing, and a forced re-seal is traced", () => {
    writeFileSync(join(dir, "arm-a.md"), "# Arm A rewritten after seeing the results\n");
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain("arm-a.md changed after sealing");
    expect(paperfolk(dir, "seal").code).toBe(2);
    const reseal = paperfolk(dir, "seal", "--force");
    expect(reseal.code).toBe(0);
    expect(reseal.stderr).toContain("re-sealing with S_0, S_1, S_1b, S_2 already taken");
    const again = paperfolk(dir, "check");
    expect(again.code).toBe(1);
    expect(again.stderr).toContain(
      "notice: re-sealed with S_0, S_1, S_1b, S_2 already taken: arm-a.md changed after sealing",
    );
    expect(paperfolk(dir, "report").code).toBe(0);
    expect(readFileSync(join(dir, "report.html"), "utf8")).toContain("Integrity notices");
  });

  it("turns C3 into insufficient_evidence when the messages promise is critical", () => {
    const sheet = join(dir, "sheets/sheet-3.yaml");
    writeFileSync(sheet, readFileSync(sheet, "utf8").replace("critical: false", "critical: true"));
    expect(paperfolk(dir, "seal", "--force").code).toBe(0);
    expect(json(paperfolk(dir, "check", "--json"))).toMatchObject({
      exit: 1,
      sheets: [{ verdict: "do_not_ship" }, { id: "C3", verdict: "insufficient_evidence" }],
    });
  });
});

describe("MenuDeck fixture: the soft verdict", () => {
  const dir = fixture("menudeck");

  it("rejects ship_with_help for C3 while its central promise was never rehearsed", () => {
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      'sheets[C3].written_verdict: says "ship_with_help" but the rules give "insufficient_evidence"',
    );
  });

  it("exits 3 with three different verdicts once the rules decide", () => {
    dropWrittenVerdicts(dir);
    const check = paperfolk(dir, "check", "--json");
    expect(check.code).toBe(3);
    expect(json(check)).toMatchObject({
      sheets: [
        { id: "C1", verdict: "ship_with_help" },
        { id: "C2", verdict: "ship" },
        { id: "C3", verdict: "insufficient_evidence" },
      ],
    });
    expect(paperfolk(dir, "report").code).toBe(0);
  });

  it("refuses a finding whose screenshot is a symlink out of the rehearsal", () => {
    const outside = join(tempDir(), "secret.png");
    writeFileSync(outside, PNG);
    const shot = join(dir, "screenshots/C3/17-menu-pending-publish.png");
    rmSync(shot);
    symlinkSync(outside, shot);
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      "screenshot screenshots/C3/17-menu-pending-publish.png does not exist",
    );
  });
});
