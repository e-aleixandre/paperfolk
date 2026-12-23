import { describe, expect, it } from "vitest";
import {
  canonical,
  compareText,
  diffAsText,
  diffLines,
  diffSnapshots,
  summarizeChanges,
  underPath,
} from "../../src/core/diff.js";

describe("diffSnapshots · structure", () => {
  it("matches collections by id, not by position, in a stable order", () => {
    const before = {
      tables: [
        { id: 2, n: "b" },
        { id: 10, n: "x" },
        { id: 1, n: "a" },
      ],
    };
    const after = {
      tables: [
        { id: 1, n: "a" },
        { id: 2, n: "B" },
        { id: 3, n: "c" },
      ],
    };
    expect(diffSnapshots(before, after, [])).toEqual([
      { type: "changed", path: "tables[id=2].n", before: "b", after: "B" },
      { type: "added", path: "tables[id=3]", after: { id: 3, n: "c" } },
      { type: "removed", path: "tables[id=10]", before: { id: 10, n: "x" } },
    ]);
  });

  it("sorts string ids as text and mixed ids deterministically", () => {
    const items = [{ id: "b" }, { id: "1a" }, { id: "10" }, { id: 9 }, { id: "09" }, { id: "a" }];
    const order = ["a[id=09]", "a[id=9]", "a[id=10]", "a[id=1a]", "a[id=a]", "a[id=b]"];
    expect(diffSnapshots({ a: [] }, { a: items }, []).map((c) => c.path)).toEqual(order);
    const reversed = diffSnapshots({ a: [] }, { a: [...items].reverse() }, []);
    expect(reversed.map((c) => c.path)).toEqual(order);
  });

  it("falls back to positions when ids are missing or repeated", () => {
    expect(diffSnapshots({ a: [1, 2] }, { a: [1, 3, 4] }, [])).toEqual([
      { type: "changed", path: "a[1]", before: 2, after: 3 },
      { type: "added", path: "a[2]", after: 4 },
    ]);
    const repeated = diffSnapshots({ a: [{ id: 1 }, { id: 1 }] }, { a: [{ id: 1 }] }, []);
    expect(repeated).toEqual([{ type: "removed", path: "a[1]", before: { id: 1 } }]);
    const objectIds = diffSnapshots({ a: [{ id: { x: 1 } }] }, { a: [] }, []);
    expect(objectIds[0]?.path).toBe("a[0]");
  });

  it("ignores volatile fields at any depth, also inside added values", () => {
    const before = { captured_at: "1", c: [{ id: 1, updated_at: "1", v: 1 }] };
    const after = {
      captured_at: "2",
      c: [
        { id: 1, updated_at: "2", v: 1 },
        { id: 2, updated_at: "x" },
      ],
    };
    expect(diffSnapshots(before, after, ["captured_at", "updated_at"])).toEqual([
      { type: "added", path: "c[id=2]", after: { id: 2 } },
    ]);
  });

  it("distinguishes null from a missing key and reports type changes", () => {
    expect(diffSnapshots({ a: null }, {}, [])).toEqual([
      { type: "removed", path: "a", before: null },
    ]);
    expect(diffSnapshots({ a: [1] }, { a: { x: 1 } }, [])).toEqual([
      { type: "changed", path: "a", before: [1], after: { x: 1 } },
    ]);
    expect(diffSnapshots(1, 2, [])).toEqual([
      { type: "changed", path: "(root)", before: 1, after: 2 },
    ]);
    expect(diffSnapshots({ a: { b: 1 } }, { a: { b: 1 } }, [])).toEqual([]);
  });
});

describe("diffLines", () => {
  it("reports lines only on one side, as a multiset", () => {
    expect(diffLines("a\nb\nb", "b\nc\na")).toEqual([
      { type: "removed", path: "line 3", before: "b" },
      { type: "added", path: "line 2", after: "c" },
    ]);
    expect(diffLines("x", "y")).toEqual([
      { type: "removed", path: "line 1", before: "x" },
      { type: "added", path: "line 1", after: "y" },
    ]);
  });
});

describe("diffSnapshots", () => {
  it("diffs text snapshots by line and anything else structurally", () => {
    expect(diffSnapshots("a", "b", [])).toEqual(diffLines("a", "b"));
    expect(diffSnapshots("a", { a: 1 }, [])).toEqual([
      { type: "changed", path: "(root)", before: "a", after: { a: 1 } },
    ]);
    expect(diffSnapshots({ t: 1, a: 1 }, { t: 2, a: 1 }, ["t"])).toEqual([]);
  });

  it("keeps a __proto__ key from the state as data", () => {
    const value = JSON.parse('{"__proto__":{"x":1}}');
    expect(JSON.stringify(canonical(value, new Set()))).toBe('{"__proto__":{"x":1}}');
  });
});

describe("text output", () => {
  it("prints every change, never truncated, with a summary", () => {
    const changes = diffSnapshots({ a: 1, b: 2 }, { a: 3, c: 4 }, []);
    expect(summarizeChanges(changes)).toBe("1 added · 1 removed · 1 changed");
    expect(diffAsText("S_0", "S_1", changes)).toBe(
      "Paperfolk · diff S_0 → S_1\n1 added · 1 removed · 1 changed\nFull detail: diff-S_0-S_1.json\n\n~ a: 1 → 3\n- b = 2\n+ c = 4\n",
    );
    expect(diffAsText("S_0", "S_1", [])).toContain("No changes.");
    expect(diffAsText("S_0", "S_1", [{ type: "added", path: "x", after: undefined }])).toContain(
      "+ x = undefined",
    );
  });
});

describe("label_field", () => {
  const before = {
    wines: [
      { id: 324141, name: "Alcorta Crianza", soldout: false },
      { id: 324143, name: "Otano Joven", soldout: false },
      { id: 9, name: "  ", soldout: false },
    ],
    meta: [{ id: 1, title: 7 }],
  };
  const after = {
    wines: [
      { id: 324141, name: "Alcorta Crianza", soldout: true },
      { id: 9, name: "  ", soldout: true },
      { id: 5, name: "x".repeat(80), tags: ["a"] },
    ],
    meta: [{ id: 1, title: 7, list: [1] }],
    plain: [1, [2]],
  };

  it("keeps the exact path and adds a readable one for labelled items", () => {
    const changes = diffSnapshots(before, after, [], "name");
    expect(changes.find((c) => c.path === "wines[id=324141].soldout")).toEqual({
      type: "changed",
      path: "wines[id=324141].soldout",
      readable: "wines[id=324141] (Alcorta Crianza).soldout",
      before: false,
      after: true,
    });
    const text = diffAsText("S_0", "S_1", changes);
    expect(text).toContain("- wines[id=324143] (Otano Joven)\n");
    expect(text).toContain(`+ wines[id=5] (${"x".repeat(59)}…)\n`);
    // A blank label is no label; numbers are labels too.
    expect(text).toContain("~ wines[id=9].soldout: false → true");
    expect(diffAsText("a", "b", diffSnapshots(before, after, [], "title"))).toContain(
      "+ meta[id=1] (7).list = [1 items]",
    );
  });

  it("summarises whole records and lists in one line without a label", () => {
    const text = diffAsText("S_0", "S_1", diffSnapshots(before, after, []));
    expect(text).toContain("- wines[id=324143] = {3 fields}");
    expect(text).toContain("+ plain = [2 items]");
    expect(diffSnapshots({ x: [1] }, { x: [1, { id: 2 }] }, [], "name")).toEqual([
      { type: "added", path: "x[1]", after: { id: 2 } },
    ]);
    expect(diffSnapshots("a", "b", [], "name")).toHaveLength(2);
  });
});

describe("helpers", () => {
  it("compares text by code point and canonicalises nested data", () => {
    expect([compareText("b", "a"), compareText("a", "b"), compareText("a", "a")]).toEqual([
      1, -1, 0,
    ]);
    expect(JSON.stringify(canonical({ b: [{ z: 1, a: 2 }], a: 1 }, new Set()))).toBe(
      '{"a":1,"b":[{"a":2,"z":1}]}',
    );
  });

  it("matches a change path under a prefix", () => {
    expect(underPath("accounts[id=a].tables", "accounts")).toBe(true);
    expect(underPath("accounts", "accounts")).toBe(true);
    expect(underPath("accounts.total", "accounts")).toBe(true);
    expect(underPath("accountsViejas", "accounts")).toBe(false);
  });
});
