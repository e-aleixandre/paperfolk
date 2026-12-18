import { describe, expect, it } from "vitest";
import { formatProblem, parseWith } from "../../src/core/issues.js";
import { RehearsalSchema, SheetSchema, SnapshotTagSchema } from "../../src/core/schemas.js";

describe("parseWith", () => {
  it("returns the parsed value with defaults", () => {
    const parsed = parseWith(SnapshotTagSchema, "S_1b", "<tag>");
    expect(parsed).toEqual({ ok: true, value: "S_1b" });
  });

  it("locates every problem in English", () => {
    const parsed = parseWith(
      SheetSchema,
      { version: 1, id: "C 1", promises: [{ id: "a" }] },
      "sheets/c.yaml",
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    const lines = parsed.problems.map(formatProblem);
    expect(lines).toContain('sheets/c.yaml → id: use letters, digits, ".", "_" or "-", no spaces');
    expect(lines.some((l) => l.startsWith("sheets/c.yaml → promises[0].text: "))).toBe(true);
    expect(parseWith(SnapshotTagSchema, 3, "<tag>")).toMatchObject({
      ok: false,
      problems: [{ where: "<tag>" }],
    });
  });
});

describe("contracts", () => {
  it("rejects repeated promises and unsafe tags", () => {
    const sheet = {
      version: 1,
      id: "C1",
      customer: "c",
      profile: "p",
      starting_point: "x",
      roles: [{ role: "r", device: "mobile", viewport: "390x844" }],
      promises: [
        { id: "a", text: "t", critical: true },
        { id: "a", text: "t", critical: false },
      ],
      day_1: ["x"],
    };
    const parsed = parseWith(SheetSchema, sheet, "f");
    expect(!parsed.ok && parsed.problems.map(formatProblem)).toEqual([
      "f → promises[1].id: duplicate promise: a",
    ]);
    for (const tag of ["../x", "diff-S_0", "a/b", ""])
      expect(SnapshotTagSchema.safeParse(tag).success).toBe(false);
  });

  it("requires a documented read-only reader", () => {
    const base = { version: 1, product: { name: "n", revision: "r" }, timezone: "UTC" };
    const writes = RehearsalSchema.safeParse({
      ...base,
      snapshot: { command: ["x"], read_only: false, read_only_how: "just trust me, it is fine" },
    });
    expect(writes.success).toBe(false);
    const ok = RehearsalSchema.parse({
      ...base,
      snapshot: { command: ["x"], read_only: true, read_only_how: "BEGIN READ ONLY" },
    });
    expect(ok.snapshot).toMatchObject({
      timeout_seconds: 60,
      format: "json",
      ignore_fields: ["captured_at"],
    });
  });
});
