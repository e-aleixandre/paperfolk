import { describe, expect, it } from "vitest";
import { formatProblem, parseWith } from "../../src/core/issues.js";
import { EnsayoSchema, FichaSchema, SnapshotTagSchema } from "../../src/core/schemas.js";

describe("parseWith", () => {
  it("returns the parsed value with defaults", () => {
    const parsed = parseWith(SnapshotTagSchema, "S_1b", "<tag>");
    expect(parsed).toEqual({ ok: true, value: "S_1b" });
  });

  it("locates every problem in Spanish", () => {
    const parsed = parseWith(
      FichaSchema,
      { version: 1, id: "F 1", promesas: [{ id: "a" }] },
      "fichas/f.yaml",
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    const lines = parsed.problemas.map(formatProblem);
    expect(lines).toContain(
      "fichas/f.yaml → id: usa letras, números, «.», «_» o «-», sin espacios",
    );
    expect(lines.some((l) => l.startsWith("fichas/f.yaml → promesas[0].texto: "))).toBe(true);
    expect(parseWith(SnapshotTagSchema, 3, "<tag>")).toMatchObject({
      ok: false,
      problemas: [{ donde: "<tag>" }],
    });
  });
});

describe("contracts", () => {
  it("rejects repeated promises and unsafe tags", () => {
    const ficha = {
      version: 1,
      id: "F1",
      cliente: "c",
      perfil: "p",
      punto_de_partida: "x",
      roles: [{ rol: "r", dispositivo: "móvil", viewport: "390x844" }],
      promesas: [
        { id: "a", texto: "t", critica: true },
        { id: "a", texto: "t", critica: false },
      ],
      dia_1: ["x"],
    };
    const parsed = parseWith(FichaSchema, ficha, "f");
    expect(!parsed.ok && parsed.problemas.map(formatProblem)).toEqual([
      "f → promesas[1].id: promesa repetida: a",
    ]);
    for (const tag of ["../x", "diff-S_0", "a/b", ""])
      expect(SnapshotTagSchema.safeParse(tag).success).toBe(false);
  });

  it("requires a documented read-only reader", () => {
    const base = { version: 1, producto: { nombre: "n", revision: "r" }, zona_horaria: "UTC" };
    const writes = EnsayoSchema.safeParse({
      ...base,
      snapshot: { command: ["x"], read_only: false, read_only_how: "porque sí, confía" },
    });
    expect(writes.success).toBe(false);
    const ok = EnsayoSchema.parse({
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
