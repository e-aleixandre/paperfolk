import { describe, expect, it } from "vitest";
import { fieldValue, hasField } from "../../src/core/check.js";
import { lookupPath, pathError } from "../../src/core/snapshot-path.js";

const data = {
  restaurants: [
    {
      id: "abc",
      name: "Alpha",
      dishes: [
        { id: 5, status: "on" },
        { id: "x.y", status: "off" },
      ],
    },
    { id: "def", name: "Beta", dishes: [] },
    { id: "dup", name: "Twin" },
    { id: "dup", name: "Twin" },
    "loose",
    null,
  ],
  summary: { tables: 8 },
};

describe("snapshot paths", () => {
  it("walks keys and numeric indices", () => {
    expect(lookupPath(data, "summary.tables")).toEqual({
      found: true,
      value: 8,
      at: ["summary", "tables"],
    });
    expect(lookupPath(data, "restaurants.[id=def].name")).toMatchObject({
      at: ["restaurants", "1", "name"],
    });
    expect(fieldValue(data, "restaurants.1.name")).toBe('"Beta"');
  });

  it("treats a bracket of digits as an array index", () => {
    expect(fieldValue(data, "restaurants[1].name")).toBe('"Beta"');
    expect(fieldValue(data, "restaurants[0].dishes[1].status")).toBe('"off"');
    expect(fieldValue(data, "restaurants.[0].name")).toBe('"Alpha"');
    expect(lookupPath(data, "restaurants[99]")).toEqual({
      found: false,
      reason: 'there is no "99"',
    });
    expect(lookupPath(data, "restaurants[-1]")).toEqual({
      found: false,
      reason: '"[-1]" is not a [key=value] selector',
    });
    expect(lookupPath(data, "restaurants[]")).toMatchObject({ found: false });
  });

  it("selects by [key=value], with or without the dot, string or number", () => {
    expect(fieldValue(data, "restaurants[id=abc].name")).toBe('"Alpha"');
    expect(fieldValue(data, "restaurants.[id=abc].name")).toBe('"Alpha"');
    expect(fieldValue(data, "restaurants[id=abc].dishes[id=5].status")).toBe('"on"');
    expect(fieldValue(data, "restaurants[id=abc].dishes[id=x.y].status")).toBe('"off"');
    expect(hasField(data, "restaurants[name=Beta]")).toBe(true);
  });

  it("explains a selector that matches nothing", () => {
    expect(lookupPath(data, "restaurants[id=zzz].name")).toEqual({
      found: false,
      reason: "no item matches [id=zzz]",
    });
    expect(lookupPath(data, "restaurants[nokey=abc]")).toMatchObject({ found: false });
    expect(lookupPath(data, "restaurants[id=abc].dishes[id=5].status.deeper")).toMatchObject({
      found: false,
    });
  });

  it("refuses an ambiguous selector instead of picking one", () => {
    const found = lookupPath(data, "restaurants[id=dup].name");
    expect(found).toEqual({
      found: false,
      reason: "2 items match [id=dup]: the path must pick exactly one",
    });
    expect(hasField(data, "restaurants[id=dup].name")).toBe(false);
  });

  it("refuses empty segments and empty paths instead of resolving to the root", () => {
    for (const path of [
      "",
      ".",
      "..",
      "a..b",
      "summary.",
      ".summary",
      "summary.[id=1].",
      "restaurants[1]x",
    ]) {
      expect(lookupPath(data, path)).toMatchObject({ found: false });
      expect(hasField(data, path)).toBe(false);
    }
    expect(lookupPath(data, "")).toEqual({ found: false, reason: "the path has an empty segment" });
    expect(lookupPath(data, "restaurants[1]x")).toEqual({
      found: false,
      reason: "unexpected text after ]",
    });
  });

  it("refuses malformed or misplaced selectors", () => {
    expect(lookupPath(data, "restaurants[id=abc")).toEqual({
      found: false,
      reason: "a [ is never closed",
    });
    expect(lookupPath(data, "restaurants[abc]")).toEqual({
      found: false,
      reason: '"[abc]" is not a [key=value] selector',
    });
    expect(lookupPath(data, "summary[id=1]")).toEqual({
      found: false,
      reason: "[id=1] is not applied to a list",
    });
    expect(lookupPath(data, "summary.nope")).toEqual({
      found: false,
      reason: 'there is no "nope"',
    });
  });

  it("tells a malformed path without any data", () => {
    expect(pathError("restaurants[id=abc].dishes.0")).toBe(null);
    expect(pathError("restaurants..name")).toBe("the path has an empty segment");
    expect(pathError("restaurants[abc]")).toBe("a [ ] holds a position or a [key=value] selector");
  });
});
