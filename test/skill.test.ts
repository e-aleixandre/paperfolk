import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { checkReport } from "../src/core/check.js";
import { RehearsalSchema, SheetSchema } from "../src/core/schemas.js";
import { ROOT } from "./helpers.js";

const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

// The documentation is part of the contract: the kit validates as shipped and
// the report.json example in SKILL.md passes the judge against the kit's sheet.
describe("kit and SKILL.md", () => {
  const rehearsal = RehearsalSchema.parse(parse(read("templates/rehearsal.yaml")));
  const sheet = SheetSchema.parse(parse(read("templates/sheets/sheet-1.yaml")));

  it("ships templates that validate", () => {
    expect(rehearsal.snapshot.read_only).toBe(true);
    expect(sheet.promises.map((p) => p.id)).toEqual([
      "C1.group-booking",
      "C1.allergies",
      "C1.seat-from-mobile",
      "C1.notifications",
    ]);
  });

  it("shows optional fields that validate once uncommented", () => {
    const uncomment = (rel: string, field: RegExp) =>
      parse(read(rel).replace(field, (block) => block.replace(/^# /gm, "")));
    const live = uncomment("templates/rehearsal.yaml", /^# baseline:\n(?:# {3}.*\n)+/m);
    expect(RehearsalSchema.parse(live).baseline).toEqual({
      revision: "main@9c1e2f7",
      repo: "../comanda-live",
    });
    const rooted = uncomment("templates/sheets/sheet-1.yaml", /^# state_root: .*\n/m);
    expect(SheetSchema.parse(rooted).state_root).toBe("accounts[id=harbor-tavern]");
  });

  it("documents a report.json that the judge accepts", () => {
    const block = /### `report\.json`\s+```json\n([\s\S]*?)```/.exec(read("SKILL.md"))?.[1];
    expect(block).toBeDefined();
    const result = checkReport({
      rehearsal,
      sheets: [{ file: "sheets/sheet-1.yaml", sheet }],
      seal: {
        paperfolk_seal: 1,
        sealed_at: "2026-12-18T08:00:00.000Z",
        complaints_required: true,
        files: {},
      },
      manifest: {},
      report: JSON.parse(String(block)),
      probe: {
        image: () => true,
        codeLines: () => 500,
        snapshots: ["S_0", "S_1", "S_1b", "S_2"].map((tag, index) => ({
          tag,
          taken_at: `2026-12-18T08:3${index}:00.000Z`,
          after_intervention: tag === "S_1b",
          reader_sha256: {},
          data: { accounts: [{ id: "harbor-tavern", bookings: index }] },
        })),
        diffFile: () => true,
      },
      diaries: [
        { file: "diaries/C1-day1.md", text: "## Complaints\n1. Stuck on my phone.\n" },
        {
          file: "diaries/C1-day2.md",
          text: "## Complaints\n1. Still stuck.\n2. A reminder came hours early.\n",
        },
      ],
    });
    expect(result.ok ? result.sheets[0]?.computed.verdict : result.problems).toBe("do_not_ship");
  });

  it("asks each blind customer for the section that check reads", () => {
    const prompt = /```text\n(You are <role>[\s\S]*?)```/.exec(read("SKILL.md"))?.[1];
    expect(prompt).toContain('headed exactly "## Complaints"');
    expect(prompt).toContain("write only None");
  });

  it("documents npm and all seven CLI commands in the README", () => {
    const readme = read("README.md");
    expect(readme).toContain("npx paperfolk init");
    for (const command of ["init", "seal", "snapshot", "check", "report", "coverage", "compare"]) {
      expect(readme).toContain(`paperfolk ${command}`);
    }
  });
});
