import { describe, expect, it } from "vitest";
import {
  canonical,
  compareText,
  diffAsText,
  diffJson,
  diffLines,
  diffSnapshots,
  resumenCambios,
  underPath,
} from "../../src/core/diff.js";

describe("diffJson", () => {
  it("matches collections by id, not by position, in a stable order", () => {
    const before = {
      mesas: [
        { id: 2, n: "b" },
        { id: 10, n: "x" },
        { id: 1, n: "a" },
      ],
    };
    const after = {
      mesas: [
        { id: 1, n: "a" },
        { id: 2, n: "B" },
        { id: 3, n: "c" },
      ],
    };
    expect(diffJson(before, after, [])).toEqual([
      { tipo: "cambio", ruta: "mesas[id=2].n", antes: "b", despues: "B" },
      { tipo: "alta", ruta: "mesas[id=3]", despues: { id: 3, n: "c" } },
      { tipo: "baja", ruta: "mesas[id=10]", antes: { id: 10, n: "x" } },
    ]);
  });

  it("sorts string ids as text and mixed ids deterministically", () => {
    const items = [{ id: "b" }, { id: "1a" }, { id: "10" }, { id: 9 }, { id: "09" }, { id: "a" }];
    const order = ["a[id=09]", "a[id=9]", "a[id=10]", "a[id=1a]", "a[id=a]", "a[id=b]"];
    expect(diffJson({ a: [] }, { a: items }, []).map((c) => c.ruta)).toEqual(order);
    const reversed = diffJson({ a: [] }, { a: [...items].reverse() }, []);
    expect(reversed.map((c) => c.ruta)).toEqual(order);
  });

  it("falls back to positions when ids are missing or repeated", () => {
    expect(diffJson({ a: [1, 2] }, { a: [1, 3, 4] }, [])).toEqual([
      { tipo: "cambio", ruta: "a[1]", antes: 2, despues: 3 },
      { tipo: "alta", ruta: "a[2]", despues: 4 },
    ]);
    const repeated = diffJson({ a: [{ id: 1 }, { id: 1 }] }, { a: [{ id: 1 }] }, []);
    expect(repeated).toEqual([{ tipo: "baja", ruta: "a[1]", antes: { id: 1 } }]);
    const objectIds = diffJson({ a: [{ id: { x: 1 } }] }, { a: [] }, []);
    expect(objectIds[0]?.ruta).toBe("a[0]");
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
    expect(diffJson(before, after, ["captured_at", "updated_at"])).toEqual([
      { tipo: "alta", ruta: "c[id=2]", despues: { id: 2 } },
    ]);
  });

  it("distinguishes null from a missing key and reports type changes", () => {
    expect(diffJson({ a: null }, {}, [])).toEqual([{ tipo: "baja", ruta: "a", antes: null }]);
    expect(diffJson({ a: [1] }, { a: { x: 1 } }, [])).toEqual([
      { tipo: "cambio", ruta: "a", antes: [1], despues: { x: 1 } },
    ]);
    expect(diffJson(1, 2, [])).toEqual([{ tipo: "cambio", ruta: "(raíz)", antes: 1, despues: 2 }]);
    expect(diffJson({ a: { b: 1 } }, { a: { b: 1 } }, [])).toEqual([]);
  });
});

describe("diffLines", () => {
  it("reports lines only on one side, as a multiset", () => {
    expect(diffLines("a\nb\nb", "b\nc\na")).toEqual([
      { tipo: "baja", ruta: "línea 3", antes: "b" },
      { tipo: "alta", ruta: "línea 2", despues: "c" },
    ]);
    expect(diffLines("x", "y")).toEqual([
      { tipo: "baja", ruta: "línea 1", antes: "x" },
      { tipo: "alta", ruta: "línea 1", despues: "y" },
    ]);
  });
});

describe("diffSnapshots", () => {
  it("diffs text snapshots by line and anything else structurally", () => {
    expect(diffSnapshots("a", "b", [])).toEqual(diffLines("a", "b"));
    expect(diffSnapshots("a", { a: 1 }, [])).toEqual([
      { tipo: "cambio", ruta: "(raíz)", antes: "a", despues: { a: 1 } },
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
    const cambios = diffJson({ a: 1, b: 2 }, { a: 3, c: 4 }, []);
    expect(resumenCambios(cambios)).toBe("1 altas · 1 bajas · 1 cambios");
    expect(diffAsText("S_0", "S_1", cambios)).toBe(
      "Paperfolk · diff S_0 → S_1\n1 altas · 1 bajas · 1 cambios\nDetalle completo: diff-S_0-S_1.json\n\n~ a: 1 → 3\n- b = 2\n+ c = 4\n",
    );
    expect(diffAsText("S_0", "S_1", [])).toContain("Sin cambios.");
    expect(diffAsText("S_0", "S_1", [{ tipo: "alta", ruta: "x", despues: undefined }])).toContain(
      "+ x = undefined",
    );
  });
});

describe("label_field", () => {
  const before = {
    wines: [
      { id: 324141, name: "Alcorta Crianza", soldout: false },
      { id: 324143, name: "Viña Otano Joven", soldout: false },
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
    const cambios = diffJson(before, after, [], "name");
    expect(cambios.find((c) => c.ruta === "wines[id=324141].soldout")).toEqual({
      tipo: "cambio",
      ruta: "wines[id=324141].soldout",
      legible: "wines[id=324141] (Alcorta Crianza).soldout",
      antes: false,
      despues: true,
    });
    const text = diffAsText("S_0", "S_1", cambios);
    expect(text).toContain("- wines[id=324143] (Viña Otano Joven)\n");
    expect(text).toContain(`+ wines[id=5] (${"x".repeat(59)}…)\n`);
    // A blank label is no label; numbers are labels too.
    expect(text).toContain("~ wines[id=9].soldout: false → true");
    expect(diffAsText("a", "b", diffJson(before, after, [], "title"))).toContain(
      "+ meta[id=1] (7).list = [1 elementos]",
    );
  });

  it("summarises whole records and lists in one line without a label", () => {
    const text = diffAsText("S_0", "S_1", diffJson(before, after, []));
    expect(text).toContain("- wines[id=324143] = {3 campos}");
    expect(text).toContain("+ plain = [2 elementos]");
    expect(diffJson({ x: [1] }, { x: [1, { id: 2 }] }, [], "name")).toEqual([
      { tipo: "alta", ruta: "x[1]", despues: { id: 2 } },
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
    expect(underPath("cuentas[id=a].mesas", "cuentas")).toBe(true);
    expect(underPath("cuentas", "cuentas")).toBe(true);
    expect(underPath("cuentas.total", "cuentas")).toBe(true);
    expect(underPath("cuentasViejas", "cuentas")).toBe(false);
  });
});
