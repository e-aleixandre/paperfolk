import { describe, expect, it } from "vitest";
import { checkActa, fieldValue, repoDe } from "../../src/core/check.js";
import { EnsayoSchema, type Ficha } from "../../src/core/schemas.js";
import {
  acta,
  captura,
  ensayo,
  ficha,
  input,
  probe,
  problemsOf,
  snap,
  withEvidence,
} from "./base.js";

// A promise that writes business state needs proof from the state reader;
// the screen alone cannot tell a saved record from a toast over a failure.

const muta: Ficha = {
  ...ficha,
  promesas: [
    { id: "F1.a", texto: "Reserva un grupo", critica: true, muta_estado: true },
    ...ficha.promesas.slice(1),
  ],
};

const con = (a: Record<string, unknown>) =>
  input({
    fichas: [{ archivo: "fichas/f1.yaml", ficha: muta }],
    acta: acta({}, { promesas: [a, { id: "F1.b", estado: "no_ensayada", motivo: "sin canal" }] }),
  });

describe("muta_estado", () => {
  it("refuses a state-changing promise verified with screenshots alone", () => {
    expect(problemsOf(con({ id: "F1.a", estado: "verificada", evidencias: [captura] }))).toEqual([
      "acta.json → fichas[F1].promesas[F1.a]: muta el estado (muta_estado: true) y nada prueba el cambio: cita un diff con cambio (la ruta que cambió) o un snapshot con un campo distinto del primer snapshot, o explica en sin_lector por qué el lector no lo ve",
    ]);
  });

  it("accepts it with a snapshot or diff, or with a stated reason that shows in the acta", () => {
    const snapshot = { tipo: "snapshot", tag: "S_1", campo: "resumen.mesas" };
    expect(
      problemsOf(con({ id: "F1.a", estado: "verificada", evidencias: [captura, snapshot] })),
    ).toEqual([]);
    const diff = { tipo: "diff", de: "S_0", a: "S_1", cambio: "cuentas" };
    expect(problemsOf(con({ id: "F1.a", estado: "verificada", evidencias: [diff] }))).toEqual([]);
    const result = checkActa(
      con({
        id: "F1.a",
        estado: "verificada",
        evidencias: [captura],
        sin_lector: "el lector no ve borradores",
      }),
    );
    expect(result.ok && result.avisos).toEqual([
      "F1.a cambia el estado y se dio por buena sin lector: el lector no ve borradores",
    ]);
  });

  it("does not take an empty diff, the baseline or a bare snapshot as proof of a change", () => {
    const same = [
      snap("S_0", { n: 1, m: 1 }),
      snap("S_1", { n: 1, m: 2 }, { taken_at: "2026-12-18T08:20:00.000Z" }),
    ];
    const value = (
      evidencias: unknown[],
      estado: Record<string, unknown> = { estado: "verificada" },
    ) => ({
      ...con({ id: "F1.a", ...estado, evidencias }),
      probe: { ...probe, snapshots: same, diffFile: () => true },
    });
    const refused = "muta el estado (muta_estado: true) y nada prueba el cambio";
    expect(problemsOf(value([{ tipo: "diff", de: "S_0", a: "S_1" }]))[0]).toContain(refused);
    expect(problemsOf(value([{ tipo: "snapshot", tag: "S_0", campo: "n" }]))[0]).toContain(refused);
    expect(problemsOf(value([{ tipo: "snapshot", tag: "S_1" }]))[0]).toContain(refused);
    // Something else changed (m), but not what the promise cites (n).
    const refusedBy = (evidencias: unknown[]) =>
      problemsOf(value(evidencias)).some((p) => p.includes(refused));
    expect(refusedBy([{ tipo: "snapshot", tag: "S_1", campo: "n" }])).toBe(true);
    expect(refusedBy([{ tipo: "snapshot", tag: "S_1", campo: "x" }])).toBe(true);
    expect(refusedBy([{ tipo: "snapshot", tag: "S_9", campo: "m" }])).toBe(true);
    expect(refusedBy([{ tipo: "diff", de: "S_0", a: "S_1", cambio: "n" }])).toBe(true);
    expect(problemsOf(value([{ tipo: "snapshot", tag: "S_1", campo: "m" }]))).toEqual([]);
    expect(problemsOf(value([{ tipo: "diff", de: "S_0", a: "S_1", cambio: "m" }]))).toEqual([]);
    expect(fieldValue({ a: undefined }, "a")).toBe("undefined");
    expect(fieldValue("linea a", "a")).toBe("presente");
    expect(fieldValue("linea a", "zz")).toBe(null);
    const config = {
      estado: "tras_intervencion",
      intervencion: { tipo: "configuracion_entrega", descripcion: "Rellenar el teléfono" },
    };
    expect(problemsOf(value([captura], config))[0]).toContain(refused);
    const rescue = {
      estado: "tras_intervencion",
      intervencion: { tipo: "rescate", descripcion: "soporte", bloqueo_original: "producto" },
    };
    expect(problemsOf(value([captura], rescue))).toEqual([]);
    const missing = { tipo: "diff", de: "S_0", a: "S_9", cambio: "m" };
    expect(problemsOf(value([missing])).some((p) => p.includes(refused))).toBe(true);
    const none = {
      ...value([{ tipo: "snapshot", tag: "S_1", campo: "m" }]),
      probe: { ...probe, snapshots: [] },
    };
    expect(problemsOf(none).some((p) => p.includes(refused))).toBe(true);
  });

  it("does not ask a failed state-changing promise for state evidence", () => {
    const fallida = { id: "F1.a", estado: "fallida", bloqueo: "producto", evidencias: [captura] };
    expect(problemsOf(con(fallida))).toEqual([]);
  });

  it("carries the shell's integrity notices into the acta, first", () => {
    const result = checkActa(input({ avisos: ["web tiene 1 archivo con cambios sin commit"] }));
    expect(result.ok && result.avisos).toEqual(["web tiene 1 archivo con cambios sin commit"]);
  });
});

describe("producto.repos", () => {
  const parse = (producto: Record<string, unknown>) =>
    EnsayoSchema.safeParse({
      ...ensayo,
      producto: { nombre: "W", revision: "r", ...producto },
    }).error?.issues.map((i) => i.message);

  it("is an alternative to producto.repo, never both, and never empty", () => {
    expect(parse({ repos: { backend: "../be", web: "../web" } })).toBe(undefined);
    expect(parse({ repo: "../x", repos: { web: "../web" } })).toEqual([
      "usa producto.repo o producto.repos, no los dos",
    ]);
    expect(parse({ repos: {} })).toEqual(["producto.repos necesita al menos un repositorio"]);
    expect(parse({ repos: { "a/b": "../x" } })?.[0]).toContain("un solo segmento, sin «/»");
  });
});

describe("cambio in a diff evidence", () => {
  const wide = [
    snap("S_0", { a: 1, b: 1, c: 1, d: 1 }),
    snap("S_1", { a: 2, b: 2, c: 2, d: 2 }, { taken_at: "2026-12-18T08:20:00.000Z" }),
    snap("S_2", { a: 2, b: 2, c: 2, d: 2 }, { taken_at: "2026-12-18T08:30:00.000Z" }),
  ];
  const cite = (de: string, a: string) =>
    problemsOf({
      ...withEvidence([{ tipo: "diff", de, a, cambio: "wines" }]),
      probe: { ...probe, snapshots: wide, diffFile: () => true },
    });

  it("accepts the readable path the .txt prints, and ignores inherited object keys", () => {
    const wines = [
      snap("S_0", { wines: [{ id: 1, name: "Alcorta", soldout: false }] }),
      snap(
        "S_1",
        { wines: [{ id: 1, name: "Alcorta", soldout: true }] },
        { taken_at: "2026-12-18T08:20:00.000Z" },
      ),
    ];
    const labelled = { ...ensayo, snapshot: { ...ensayo.snapshot, label_field: "name" } };
    const cited = (cambio: string) =>
      problemsOf({
        ...withEvidence([{ tipo: "diff", de: "S_0", a: "S_1", cambio }]),
        ensayo: labelled,
        probe: { ...probe, snapshots: wines, diffFile: () => true },
      });
    expect(cited("wines[id=1] (Alcorta).soldout")).toEqual([]);
    expect(cited("wines[id=1].soldout")).toEqual([]);
    const producto = { nombre: "W", revision: "r", repos: { web: "../web" } };
    expect(repoDe(producto, "constructor/x.ts")).toBe(
      "constructor/x.ts no empieza por un repositorio de producto.repos (web/…)",
    );
  });

  it("names the paths the diff does change when the cited one is not there", () => {
    expect(cite("S_0", "S_1")[0]).toContain(
      "no tiene ningún cambio en «wines»: cambia «a», «b», «c» y 1 más",
    );
    expect(cite("S_1", "S_2")[0]).toContain(
      "el diff S_1 → S_2 está vacío: no prueba ningún cambio en «wines»",
    );
  });
});
