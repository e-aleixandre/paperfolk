import { describe, expect, it } from "vitest";
import { nameProblems, scanFile, scanText, secretKinds } from "../../src/core/secrets.js";

const A20 = "aB3dE5gH7jK9mN1pQ3sT";
const header = (flavor: string): string =>
  `${"-".repeat(5)}BEGIN ${flavor}PRIVATE KEY${"-".repeat(5)}`;
const SAMPLES: ReadonlyArray<readonly [string, string]> = [
  ["Bearer token", `Authorization: Bearer ${A20}.x-y_z`],
  ["API key (sk-)", `key sk-proj-${A20}`],
  ["GitHub token (ghp_)", `ghp_${"a".repeat(20)}`],
  ["npm token (npm_)", `npm_${"B".repeat(20)}`],
  ["webhook secret (whsec_)", `whsec_${"c".repeat(16)}`],
  ["private key", header("RSA ")],
  ["private key", header("")],
  ["private key", header("EC ")],
  ["private key", header("OPENSSH ")],
];

describe("secretKinds", () => {
  it.each(SAMPLES)("finds a %s", (kind, text) => {
    expect(secretKinds(`before ${text} after`)).toEqual([kind]);
  });

  it.each([`bearer ${A20}`, `BEARER\t${A20}`, `Bearer \t ${A20}`])("finds %j", (text) => {
    expect(secretKinds(text)).toEqual(["Bearer token"]);
  });

  it.each([
    "Bearer short1",
    "the task-management-dashboard-release-flow-here",
    "risk-assessment-framework-document-2",
    `my_sk-${A20}`,
    `xghp_${"a".repeat(20)}`,
    "ghp_short",
    "npm_install",
    "whsec_123",
    "whsec_ and Bearer <token>",
    "-----BEGIN CERTIFICATE-----",
    "the Bearer of the keys was slow, bearer authentication scheme",
    `Bearer\n${A20}`,
  ])("lets normal text through: %s", (text) => {
    expect(secretKinds(text)).toEqual([]);
  });
});

describe("scanText", () => {
  it("gives the line of each finding, once per kind, and never the value", () => {
    const text = `fine\r\nline two ghp_${"z".repeat(30)} ghp_${"y".repeat(30)}\nsk-${A20}\n`;
    const hits = scanText(text, "diaries/a.md");
    expect(hits).toEqual([
      { file: "diaries/a.md", line: 2, kind: "GitHub token (ghp_)" },
      { file: "diaries/a.md", line: 3, kind: "API key (sk-)" },
    ]);
    expect(JSON.stringify(hits)).not.toContain("zzzz");
  });

  it("decodes JSON escapes on the line it finds them", () => {
    const text = `{\n"a": "ok",\n"b": "\\u0042earer ${A20}\\n", "c": "\\q", "d": "${header("")}\\nMII"\n}`;
    expect(scanText(text, "report.json")).toEqual([
      { file: "report.json", line: 3, kind: "private key" },
      { file: "report.json", line: 3, kind: "Bearer token" },
    ]);
  });

  it("decodes escaped quotes inside a string and leaves stray backslashes alone", () => {
    expect(scanText(`"say \\"\\u0073k-${A20}\\""`, "s.json")).toHaveLength(1);
    expect(scanText(`C:\\temp\\notes "unterminated \\`, "s.md")).toEqual([]);
  });
});

describe("scanFile", () => {
  it("turns hits into problems that name the file and line, not the value", () => {
    const problems = scanFile(Buffer.from(`ok\n${header("RSA ")}\n`), "diaries/a.md");
    expect(problems).toEqual([
      {
        where: "diaries/a.md line 2",
        message: "contains a private key: redact it before sharing report.html",
      },
    ]);
  });

  it("says when a file is not text instead of guessing", () => {
    expect(scanFile(Buffer.from([0x61, 0, 0x62]), "snapshots/S_0.json")).toEqual([
      {
        where: "snapshots/S_0.json",
        message: "is not a text file, so it cannot be checked for secrets",
      },
    ]);
  });

  it("accepts clean text", () => {
    expect(scanFile(Buffer.from("all good"), "report.json")).toEqual([]);
  });
});

describe("nameProblems", () => {
  it("withholds a file name that is itself a secret", () => {
    expect(nameProblems(`diaries/ghp_${"x".repeat(25)}.md`)).toEqual([
      {
        where: "diaries/(name withheld)",
        message:
          "the file name looks like a GitHub token (ghp_): rename it, redact it before sharing report.html",
      },
    ]);
    expect(nameProblems(`ghp_${"x".repeat(25)}`)[0]?.where).toBe("(name withheld)");
  });

  it("has nothing to say about an ordinary name", () => {
    expect(nameProblems("diaries/c1-day1.md")).toEqual([]);
  });
});
