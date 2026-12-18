import { describe, expect, it } from "vitest";
import { describeDrift, driftOf, hasDrift } from "../../src/core/seal.js";

const h = (c: string) => c.repeat(64);

describe("driftOf", () => {
  it("lists changed, added and removed files in a stable order", () => {
    const drift = driftOf(
      { "sheets/b.yaml": h("1"), "rehearsal.yaml": h("2"), "bets.md": h("3") },
      { "rehearsal.yaml": h("9"), "sheets/b.yaml": h("1"), "arm-a.md": h("4") },
    );
    expect(drift).toEqual({
      changed: ["rehearsal.yaml"],
      added: ["arm-a.md"],
      removed: ["bets.md"],
    });
    expect(hasDrift(drift)).toBe(true);
    expect(describeDrift(drift)).toEqual([
      "rehearsal.yaml changed after sealing",
      "arm-a.md appeared after sealing",
      "bets.md disappeared after sealing",
    ]);
  });

  it("finds no drift when the hashes match", () => {
    const files = { "rehearsal.yaml": h("a") };
    expect(hasDrift(driftOf(files, { ...files }))).toBe(false);
  });
});
