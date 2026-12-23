import { describe, expect, it } from "vitest";
import { checkReport } from "../../src/core/check.js";
import {
  COMPLAINTS_NOT_CHECKED,
  complaintsLine,
  parseComplaints,
} from "../../src/core/complaints.js";
import { runNotices } from "../../src/core/notices.js";
import { notices } from "../../src/core/report-frame.js";
import { input, problemsOf, report, screenshot, seal, sheet } from "./base.js";

const section = (...lines: string[]) => ["# Day 1", "", "## Complaints", ...lines, ""].join("\n");

/** The complaints as single lines, or "<line>: <message>" when they cannot be read. */
function read(diary: string): string[] | string {
  const parsed = parseComplaints(diary);
  return parsed.ok
    ? parsed.complaints.map((c) => c.parts.join(" ").replace(/\s+/g, " ").trim())
    : `${parsed.line}: ${parsed.message}`;
}

describe("parseComplaints · accepted", () => {
  it("reads one complaint per number, with wrapped lines, bullets and paragraphs", () => {
    const diary = section(
      "",
      "1. The total changed",
      "   after I paid.",
      "",
      "   I tried twice.",
      "2. Slow:",
      "   - at noon",
      "\t* and at night",
      "",
      "3.",
      "   Text on the next line.",
    );
    expect(read(diary)).toEqual([
      "The total changed after I paid. I tried twice.",
      "Slow: - at noon * and at night",
      "Text on the next line.",
    ]);
  });

  it("reads CRLF, old Mac line ends and a byte order mark", () => {
    const text = section("1. One", "2. Two");
    expect(read(text.replaceAll("\n", "\r\n"))).toEqual(["One", "Two"]);
    expect(read(text.replaceAll("\n", "\r"))).toEqual(["One", "Two"]);
    expect(read("\uFEFF## Complaints  \n1. One")).toEqual(["One"]);
  });

  it("accepts None, and counts beyond nine", () => {
    for (const none of ["None", "none.", "NONE  "]) expect(read(section("", none))).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => `${i + 1}. Item ${i + 1}`);
    expect(read(section(...many))).toHaveLength(12);
  });

  it("ignores headings and numbers inside code blocks", () => {
    const template = ["```md", "## Complaints", "1. Not mine", "```"];
    const diary = [
      ...template,
      "~~~~",
      "```",
      "~~~",
      "~~~~",
      "inline ```code``` here",
      "## Complaints",
      "1. The page showed",
      "   ```text",
      "   1. raw",
      "   ## Heading",
      "   ```",
      "2. ```",
      "   only code",
      "   `````",
      "3. Three",
    ];
    expect(read(diary.join("\n"))).toEqual([
      "The page showed ```text 1. raw ## Heading ```",
      "``` only code `````",
      "Three",
    ]);
  });
});

describe("parseComplaints · rejected with its line", () => {
  const MISSING =
    'null: has no "## Complaints" section: ask that customer to add it at the end, with a numbered list or None';
  const LIST =
    'is not part of the list of complaints: start each complaint at the left margin with its number ("1. …") and indent its other lines, or write only None';

  it("a missing, misspelt or hidden section", () => {
    for (const diary of [
      "",
      "# Day 1\n1. x",
      "### Complaints\nNone",
      "## complaints\nNone",
      "## Quejas\nNone",
      "```\n## Complaints\nNone\n```",
    ]) {
      expect(read(diary)).toBe(MISSING);
    }
  });

  it("an empty section", () => {
    const empty =
      '3: the "## Complaints" section is empty: ask that customer to list their complaints or write None';
    expect(read(section())).toBe(empty);
    expect(read(section("", "  "))).toBe(empty);
  });

  it("any heading after the section, which could hide more complaints", () => {
    const last = (at: number) =>
      `${at}: the "## Complaints" section must be last: move any other section before it, or join this one to the list if it holds complaints`;
    const after = [
      "## Complaints (continued)",
      "## complaints",
      "## Complaints",
      "# Notes",
      "### More",
      "  ## Also",
    ];
    for (const heading of after) {
      expect(read(section("1. One", "2. Two", "", heading, "3. Three")), heading).toBe(last(7));
      expect(read(section("None", heading, "1. One")), heading).toBe(last(5));
      expect(read(section(heading, "text")), heading).toBe(last(4));
    }
  });

  it("repeated numbers, restarts and gaps", () => {
    const wrong = (at: number, found: number, expected: number) =>
      `${at}: complaint number ${found} should be ${expected}: number them 1, 2, 3… with no repeats or gaps`;
    expect(read(section("1. a", "1. b"))).toBe(wrong(5, 1, 2));
    expect(read(section("1. a", "2. b", "", "1. c"))).toBe(wrong(7, 1, 3));
    expect(read(section("1. a", "3. b"))).toBe(wrong(5, 3, 2));
    expect(read(section("0. a"))).toBe(wrong(4, 0, 1));
  });

  it("any line that could hide a complaint", () => {
    for (const line of [
      "- bullet",
      "1) parenthesis",
      "1.no space",
      "Nothing to report",
      "  1. indented list",
      "---",
    ]) {
      expect(read(section(line)), line).toBe(`4: ${LIST}`);
      if (/^\s/.test(line)) continue;
      expect(read(section("1. a", line)), line).toBe(`5: ${LIST}`);
    }
    expect(read(section("None", "1. a"))).toBe(`4: ${LIST}`);
    expect(read(section("1. a", "   ```", "2. b", "   ```"))).toBe(`6: ${LIST}`);
  });

  it("numbers nested in a complaint, and complaints with no text", () => {
    for (const nested of [" 2. b", "   1. b", "\t2) b"]) {
      expect(read(section("1. a", nested))).toBe(
        "5: a numbered line inside complaint 1 cannot be cited: start it at the left margin as its own complaint, or use a bullet if it is only a detail",
      );
    }
    expect(read(section("1. a", "2.", "3. c"))).toBe("5: complaint 2 has no text");
  });

  it("a code block that never closes, before or inside the section", () => {
    const never = "opens a code block that is never closed: close it";
    expect(read("```\n## Complaints\n1. a")).toBe(`1: ${never}`);
    expect(read(section("1. a", "   ```", "2. b"))).toBe(`5: ${never}`);
  });

  it("very long lines, in linear time", () => {
    const n = 1_000_000;
    const started = performance.now();
    expect(read(`${"`".repeat(n)}x\`\n${section("None")}`)).toEqual([]);
    expect(read(section(`1.${" ".repeat(n)}a\u2028b`))).toEqual(["a b"]);
    expect(performance.now() - started).toBeLessThan(10_000);
  });
});

const finding = (id: string, complaints?: unknown) => ({
  id,
  title: "Slow",
  sheet: "C1",
  area: "product",
  severity: "friction",
  evidence: [screenshot],
  ...(complaints === undefined ? {} : { complaints }),
});
const dropped = (complaints: unknown) => ({
  title: "Cookie",
  type: "false_positive",
  reason: "intended",
  complaints,
});
const diary = (name: string, ...lines: string[]) => ({
  file: `diaries/${name}`,
  text: section(...lines),
});

describe("checkReport · every complaint has a destination", () => {
  const diaries = [
    diary("C1-day1.md", "1. One", "2. Two"),
    diary("C1-day2.md", "1. Three", "2. Four"),
  ];

  it("names and quotes the ones cited nowhere", () => {
    const cited = report({ findings: [finding("F1", ["C1-day1#1", "C1-day2#1"])] });
    expect(problemsOf(input({ diaries, report: cited }))).toEqual([
      `diaries/C1-day1.md line 5: complaint C1-day1#2 (“Two”) is not resolved: confirm it in findings or give the reason in dismissed, and add "C1-day1#2" to that item's complaints`,
      `diaries/C1-day2.md line 5: complaint C1-day2#2 (“Four”) is not resolved: confirm it in findings or give the reason in dismissed, and add "C1-day2#2" to that item's complaints`,
    ]);
  });

  it("keeps the verdict and counts a complaint cited twice once", () => {
    const resolved = report({
      findings: [finding("F1", ["C1-day1#1", "C1-day1#1", "C1-day2#1"]), finding("F2")],
      dismissed: [dropped(["C1-day1#2", "C1-day2#1"]), dropped(["C1-day2#2"])],
    });
    const result = checkReport(input({ diaries, report: resolved }));
    expect(result.ok && result.exit).toBe(0);
    expect(result.ok && result.notices).toEqual([]);
    const tally = result.ok ? result.complaints : null;
    expect(tally).toEqual({ total: 4, findings: 1, dismissed: 2, both: 1, diaries: 2 });
    if (tally === null) return;
    expect(complaintsLine(tally)).toBe(
      "Complaints: 4 resolved (1 in findings, 2 dismissed, 1 in both)",
    );
    expect(complaintsLine({ ...tally, total: 3, both: 0 })).toBe(
      "Complaints: 3 resolved (1 in findings, 2 dismissed)",
    );
    const none = { total: 0, findings: 0, dismissed: 0, both: 0 };
    expect(complaintsLine({ ...none, diaries: 1 })).toBe("Complaints: none listed (1 diary)");
    expect(complaintsLine({ ...none, diaries: 2 })).toBe("Complaints: none listed (2 diaries)");
  });

  it("rejects references to a diary or a number that does not exist", () => {
    const broken = [diary("C1-day1.md", "None"), diary("C1-day3.md", "oops")];
    const refs = ["C1-day1#1", "C1-day2#1", "C1-day1.md#1", "/home/alice/C1-day1#1", "C1-day3#9"];
    expect(
      problemsOf(
        input({
          diaries: broken,
          report: report({ findings: [finding("F1", refs)], dismissed: [dropped(["C9-day1#1"])] }),
        }),
      ).filter((p) => p.startsWith("report.json")),
    ).toEqual([
      "report.json → findings[F1]: cites complaint C1-day1#1, but that diary lists only 0",
      "report.json → findings[F1]: cites complaint C1-day2#1, but diaries/ has no file C1-day2.md",
      "report.json → findings[F1]: cites complaint C1-day1.md#1, but diaries/ has no file C1-day1.md.md",
      "report.json → findings[F1]: cites complaint [local path], but diaries/ has no file [local path]",
      "report.json → dismissed[0]: cites complaint C9-day1#1, but diaries/ has no file C9-day1.md",
    ]);
    for (const ref of ["C1-day1", "C1-day1#0", "C1-day1#01", "#1", 3]) {
      const problems = problemsOf(input({ report: report({ findings: [finding("F1", [ref])] }) }));
      expect(problems[0], String(ref)).toContain("report.json → findings[0].complaints[0]: ");
    }
  });
});

describe("checkReport · what messages show", () => {
  it("shortens the quote and never shows credentials, local paths or control codes", () => {
    const token = "k".repeat(24);
    const quoted = problemsOf(
      input({
        diaries: [
          diary(
            "C1-day1.md",
            `1. ${"word ".repeat(40)}`,
            "2. It says Bearer",
            `   ${token} on screen`,
            "3. Saved to /home/alice/shots/1.png",
            "   \u001b[31mred",
          ),
        ],
      }),
    );
    expect(quoted).toHaveLength(3);
    expect(quoted[0]).toContain(`(“${"word ".repeat(20).trimEnd()}…”)`);
    expect(quoted[1]).toContain("(“text withheld: it looks like a credential”)");
    expect(quoted[2]).toContain("(“Saved to [local path] [31mred”)");
  });

  it("shows file names as safely as text, without changing how they are looked up", () => {
    const name = "week \u202e\u001b[2J/late";
    const diaries = [
      diary("C1-day1.md", "1. See **/home/guest/x.png**, \u2066then\u2069 /settings/team"),
      diary(`${name}.md`, "1. Late"),
      diary("at /home/guest/a.md", "oops"),
      diary(`Bearer\n${"k".repeat(24)}.md`, "oops"),
    ];
    expect(problemsOf(input({ diaries }))).toEqual([
      expect.stringMatching(/^diaries\/at \[local path\] line 4: is not/),
      expect.stringMatching(/^text withheld: it looks like a credential: is not/),
      expect.stringContaining("(“See **[local path]**, then /settings/team”)"),
      expect.stringMatching(/^diaries\/week \[2J\/late.md line 4: complaint week \[2J\/late#1/),
    ]);
    const cited = report({ findings: [finding("F1", ["C1-day1#1", `${name}#1`])] });
    expect(problemsOf(input({ diaries: diaries.slice(0, 2), report: cited }))).toEqual([]);
  });
});

describe("checkReport · which files are diaries", () => {
  const NO_DIARY =
    "diaries/: sheet C1 was rehearsed but has no diary: copy the one its customer wrote to diaries/C1-day1.md";

  it("requires one for each rehearsed sheet, without confusing C1 with C10", () => {
    for (const name of ["C10-day1.md", "C1.md", "C1-dayone.md", "week/C1-day1.md", "AC1-day1.md"]) {
      expect(problemsOf(input({ diaries: [diary(name, "None")] })), name).toEqual([NO_DIARY]);
    }
    for (const name of ["C1-day2.md", "C1-day1-waiter.md"]) {
      expect(problemsOf(input({ diaries: [diary(name, "None")] })), name).toEqual([]);
    }
    const ten = { file: "sheets/c10.yaml", sheet: { ...sheet, id: "C10" } };
    const both = report();
    both.sheets.push({ ...both.sheets[0], id: "C10" } as (typeof both.sheets)[0]);
    const two = input({ diaries: [diary("C10-day1.md", "None")], report: both });
    expect(problemsOf({ ...two, sheets: [...two.sheets, ten] })).toEqual([NO_DIARY]);
  });

  it("gives a file to its longest sheet id only", () => {
    const longer = { file: "sheets/x.yaml", sheet: { ...sheet, id: "C1-day1" } };
    const both = report();
    both.sheets.push({ ...both.sheets[0], id: "C1-day1" } as (typeof both.sheets)[0]);
    const two = (...names: string[]) => {
      const base = input({ diaries: names.map((n) => diary(n, "None")), report: both });
      return problemsOf({ ...base, sheets: [...base.sheets, longer] });
    };
    expect(two("C1-day1-day1.md")).toEqual([NO_DIARY]);
    expect(two("C1-day1.md")).toEqual([
      "diaries/: sheet C1-day1 was rehearsed but has no diary: copy the one its customer wrote to diaries/C1-day1-day1.md",
    ]);
    expect(two("C1-day1.md", "C1-day1-day1.md")).toEqual([]);
  });

  it("notices each planned day without a diary, for rehearsed sheets only", () => {
    const missing = (day: number) =>
      `C1 has Day ${day} tasks but no Day ${day} diary: if that act took place, copy its diary before closing the rehearsal`;
    const planned = { file: "sheets/c1.yaml", sheet: { ...sheet, day_2: ["Come back"] } };
    const noticed = (sheets: (typeof planned)[], names: string[], value = report()) => {
      const diaries = names.map((n) => diary(n, "None"));
      const result = checkReport(input({ sheets, diaries, report: value }));
      return result.ok ? result.notices : result.problems;
    };
    expect(noticed([planned], ["C1-day1.md"])).toEqual([missing(2)]);
    expect(noticed([planned], ["C1-day2-waiter.md"])).toEqual([missing(1)]);
    expect(noticed([planned], ["C1-day3.md"])).toEqual([missing(1), missing(2)]);
    expect(noticed([planned], ["C1-day1-chef.md", "C1-day2-waiter.md"])).toEqual([]);
    const oneDay = { file: "sheets/c1.yaml", sheet };
    expect(noticed([oneDay], ["C1-day1.md"])).toEqual([]);
    const promises = ["C1.a", "C1.b"].map((id) => ({ id, state: "untested", reason: "no time" }));
    expect(noticed([planned], ["C1-day1.md"], report({}, { promises }))).toEqual([]);
  });

  it("does not ask for the diary of a sheet nobody rehearsed", () => {
    const promises = ["C1.a", "C1.b"].map((id) => ({ id, state: "untested", reason: "no time" }));
    const result = checkReport(input({ diaries: [], report: report({}, { promises }) }));
    expect(result.ok && result.exit).toBe(3);
  });

  it("reads every .md file, and rejects a diary it cannot read", () => {
    const files = [
      diary("C1-day1.md", "None"),
      diary("week/extra.md", "1. Late"),
      { file: "diaries/.gitkeep", text: "" },
      { file: "diaries/.C1-day2", text: "1. Lost" },
      { file: "diaries/C1-day2.txt", text: "1. Lost" },
      { file: "diaries/C1-day3.md", text: "no section" },
    ];
    expect(problemsOf(input({ diaries: files }))).toEqual([
      "diaries/.C1-day2: is not a .md file, so its complaints cannot be read: save the diary as .md",
      "diaries/C1-day2.txt: is not a .md file, so its complaints cannot be read: save the diary as .md",
      'diaries/C1-day3.md: has no "## Complaints" section: ask that customer to add it at the end, with a numbered list or None',
      expect.stringContaining("diaries/week/extra.md line 4: complaint week/extra#1"),
    ]);
  });
});

describe("checkReport · rehearsals first sealed before the rule", () => {
  const { complaints_required: _, ...older } = seal;

  it("ignores the diaries and says so once", () => {
    const messy = [diary("C1-day1.md", "oops"), { file: "diaries/x.txt", text: "" }];
    const cited = report({ findings: [finding("F1", ["C9-day9#9"])] });
    const result = checkReport(input({ seal: older, diaries: messy, report: cited }));
    expect(result).toMatchObject({ ok: true, exit: 0, complaints: null });
    expect(result.ok && result.notices).toEqual([COMPLAINTS_NOT_CHECKED]);
  });

  it("carries the notice to the pages as a routine note", () => {
    expect(runNotices([{ name: "stock", notices: [COMPLAINTS_NOT_CHECKED] }])).toEqual([
      `stock: ${COMPLAINTS_NOT_CHECKED}`,
    ]);
    const page = notices([COMPLAINTS_NOT_CHECKED]).html;
    expect(page).toContain(COMPLAINTS_NOT_CHECKED);
    expect(page).not.toContain(" open");
  });
});

describe("a complaint dismissed only in another sheet", () => {
  const other = { ...sheet, id: "C2", promises: [{ id: "C2.a", text: "Pays", critical: true }] };
  const paid = { id: "C2.a", state: "verified", evidence: [screenshot] };
  const own = { id: "F1", title: "Slow", area: "product", severity: "friction" };
  const finding = (id: string) => ({ ...own, sheet: id, evidence: [screenshot] });
  const dropped = (id?: string) => ({
    title: "No",
    type: "unconfirmed",
    reason: "Not seen",
    ...(id !== undefined && { sheet: id }),
  });
  const noticed = (findings: unknown[], dismissed: unknown[], file = "C1-day1") => {
    const first = report().sheets;
    const cite = (item: unknown) => ({ ...(item as object), complaints: [`${file}#1`] });
    const result = checkReport(
      input({
        sheets: [
          { file: "sheets/c1.yaml", sheet },
          { file: "sheets/c2.yaml", sheet: other },
        ],
        report: report({
          sheets: [...first, { id: "C2", summary: "Fine", promises: [paid] }],
          findings: findings.map(cite),
          dismissed: dismissed.map(cite),
        }),
        diaries: [
          { file: "diaries/C1-day1.md", text: section("None") },
          { file: "diaries/C2-day1.md", text: section("None") },
          { file: `diaries/${file}.md`, text: section("1. A false price") },
        ],
      }),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    return result.notices.filter((n) => n.startsWith("complaints dismissed only"));
  };

  it("is noticed once, naming the complaint and where it went", () => {
    expect(noticed([], [dropped("C2")])).toEqual([
      "complaints dismissed only in another customer's sheet: C1-day1#1 (in C2). Check that each reason answers what that customer wrote",
    ]);
  });

  it("is fine when it is confirmed anywhere, or its own sheet or no sheet dismisses it", () => {
    expect(noticed([finding("C2")], [])).toEqual([]);
    expect(noticed([finding("C2")], [dropped("C2")])).toEqual([]);
    expect(noticed([], [dropped("C2"), dropped("C1")])).toEqual([]);
    expect(noticed([finding("C1")], [dropped("C2")])).toEqual([]);
    expect(noticed([finding("C2")], [dropped()])).toEqual([]);
    expect(noticed([], [dropped()])).toEqual([]);
    // Not the diary of any sheet: nothing says whose complaint it is.
    expect(noticed([], [dropped("C2")], "notes")).toEqual([]);
  });
});
