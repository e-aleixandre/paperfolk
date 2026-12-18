import { describe, expect, it } from "vitest";
import { checkActa, hasField, parseCodeRef, repoDe } from "../../src/core/check.js";
import type { Ensayo, Ficha } from "../../src/core/schemas.js";
import {
  acta,
  captura,
  ensayo,
  ficha,
  input,
  manifest,
  probe,
  problemsOf,
  seal,
  withEvidence,
} from "./base.js";

describe("checkActa · intact record", () => {
  it("computes the verdict and the exit code", () => {
    const result = checkActa(input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.exit).toBe(0);
    expect(result.avisos).toEqual([]);
    expect(result.fichas[0]?.calculo.veredicto).toBe("entregar");
  });

  it("accepts a written verdict that matches and warns about a re-seal", () => {
    const resealed = { ...seal, history: [{ sealed_at: seal.sealed_at, files: manifest }] };
    const result = checkActa(
      input({ seal: resealed, acta: acta({}, { veredicto_redactado: "entregar" }) }),
    );
    expect(result.ok && result.avisos).toEqual(["se volvió a sellar antes del primer snapshot"]);
  });
});

describe("checkActa · seal and files", () => {
  it("requires the seal and the acta", () => {
    expect(problemsOf(input({ seal: null, acta: null }))).toEqual([
      "seal.json: falta: ejecuta paperfolk seal antes de abrir el navegador",
      "acta.json: falta: el Regidor lo escribe al cerrar el ensayo (ver SKILL.md, Fase 4)",
    ]);
    expect(problemsOf(input({ seal: null }))).toHaveLength(1);
  });

  it("rejects a malformed seal and an acta that is not valid", () => {
    expect(problemsOf(input({ seal: { paperfolk_seal: 2 } })).length).toBeGreaterThan(0);
    const bad = problemsOf(input({ acta: { version: 1, fichas: [{ id: "F1" }] } }));
    expect(bad.some((p) => p.startsWith("acta.json → fichas[0].resumen"))).toBe(true);
  });

  it("detects fichas, apuestas or brazo-a changed after sealing", () => {
    const now = {
      "ensayo.yaml": manifest["ensayo.yaml"],
      "fichas/f1.yaml": "c".repeat(64),
      "brazo-a.md": "d".repeat(64),
    };
    expect(problemsOf(input({ manifest: now }))).toEqual([
      "seal.json: fichas/f1.yaml cambió después de sellar: lo sellado ya no es lo ensayado",
      "seal.json: brazo-a.md apareció después de sellar: lo sellado ya no es lo ensayado",
    ]);
    expect(
      problemsOf(input({ manifest: { "fichas/f1.yaml": manifest["fichas/f1.yaml"] } })),
    ).toEqual([
      "seal.json: ensayo.yaml desapareció después de sellar: lo sellado ya no es lo ensayado",
    ]);
  });
});

describe("checkActa · promise coverage", () => {
  it("requires every promise sold, and only those, once", () => {
    const promesas = [
      { id: "F1.a", estado: "verificada", evidencias: [captura] },
      { id: "F1.a", estado: "verificada", evidencias: [captura] },
      { id: "F1.z", estado: "no_ensayada", motivo: "x" },
    ];
    expect(problemsOf(input({ acta: acta({}, { promesas }) }))).toEqual([
      "acta.json → fichas[F1].promesas[F1.a]: promesa repetida",
      "acta.json → fichas[F1].promesas[F1.z]: fichas/f1.yaml no declara esta promesa; las promesas se venden en la ficha, antes de sellar",
      "acta.json → fichas[F1]: falta la promesa F1.b («Avisos»): dale estado verificada, fallida, tras_intervencion o no_ensayada",
    ]);
  });

  it("requires every ficha, and only known ones, once", () => {
    const f1 = acta().fichas[0];
    const value = { version: 1, fichas: [f1, f1, { ...f1, id: "F9" }] };
    const other: Ficha = { ...ficha, id: "F2" };
    const problems = problemsOf(
      input({
        acta: value,
        fichas: [
          { archivo: "fichas/f1.yaml", ficha },
          { archivo: "fichas/f2.yaml", ficha: other },
        ],
      }),
    );
    expect(problems).toEqual([
      "acta.json → fichas[F1]: ficha repetida",
      "acta.json → fichas[F9]: no hay ninguna ficha con ese id en fichas/",
      "acta.json → fichas: falta la ficha F2 (fichas/f2.yaml)",
    ]);
  });
});

describe("checkActa · written verdict", () => {
  it("rejects a soft verdict with the exact reason (BiteRim F3)", () => {
    const promesas = [
      { id: "F1.a", estado: "no_ensayada", motivo: "recuentos en el mismo minuto." },
      { id: "F1.b", estado: "no_ensayada", motivo: "sin canal" },
    ];
    expect(
      problemsOf(
        input({ acta: acta({}, { promesas, veredicto_redactado: "entregar_con_ayuda" }) }),
      ),
    ).toEqual([
      "acta.json → fichas[F1].veredicto_redactado: dice «entregar_con_ayuda» pero las reglas dan «sin_base_para_decidir»: «Reserva un grupo» (F1.a) no se ensayó: recuentos en el mismo minuto. Corrige los estados o quita veredicto_redactado",
    ]);
  });

  it("rejects an over-reaction and explains it with the delivery condition (TableRim F3)", () => {
    const promesas = [
      {
        id: "F1.a",
        estado: "tras_intervencion",
        intervencion: { tipo: "configuracion_entrega", descripcion: "Rellenar el teléfono." },
        evidencias: [captura],
      },
      { id: "F1.b", estado: "no_ensayada", motivo: "sin canal" },
    ];
    const problems = problemsOf(
      input({ acta: acta({}, { promesas, veredicto_redactado: "no_entregar" }) }),
    );
    expect(problems).toEqual([
      "acta.json → fichas[F1].veredicto_redactado: dice «no_entregar» pero las reglas dan «entregar_con_ayuda»: Rellenar el teléfono. Corrige los estados o quita veredicto_redactado",
    ]);
  });

  it("explains a mismatch with no reason when the computed verdict is a clean delivery", () => {
    const problems = problemsOf(input({ acta: acta({}, { veredicto_redactado: "no_entregar" }) }));
    expect(problems[0]).toContain("las reglas dan «entregar». Corrige");
  });

  it("does not compare the written verdict while the ficha has other problems", () => {
    const promesas = [{ id: "F1.a", estado: "verificada", evidencias: [captura] }];
    const problems = problemsOf(
      input({ acta: acta({}, { promesas, veredicto_redactado: "no_entregar" }) }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("falta la promesa F1.b");
  });

  it("exits 1 and 3 for intact records that say no or have no basis", () => {
    const fail = [
      { id: "F1.a", estado: "fallida", bloqueo: "producto", evidencias: [captura] },
      { id: "F1.b", estado: "no_ensayada", motivo: "x" },
    ];
    const one = checkActa(input({ acta: acta({}, { promesas: fail }) }));
    expect(one.ok && one.exit).toBe(1);
    const gap = [
      { id: "F1.a", estado: "no_ensayada", motivo: "x" },
      { id: "F1.b", estado: "no_ensayada", motivo: "x" },
    ];
    const three = checkActa(input({ acta: acta({}, { promesas: gap }) }));
    expect(three.ok && three.exit).toBe(3);
  });
});

describe("checkActa · evidence", () => {
  it("accepts every kind of evidence that exists", () => {
    const evidencias = [
      captura,
      { tipo: "codigo", ref: "src/app.ts:10-100" },
      { tipo: "snapshot", tag: "S_1" },
      { tipo: "snapshot", tag: "S_1", campo: "resumen.mesas" },
      { tipo: "diff", de: "S_0", a: "S_1" },
      { tipo: "diff", de: "S_0", a: "S_1", cambio: "cuentas[id=t].mesas" },
    ];
    expect(problemsOf(withEvidence(evidencias))).toEqual([]);
  });

  it("rejects evidence that cannot be verified, saying how to fix it", () => {
    const evidencias = [
      { tipo: "captura", ruta: "capturas/no.png" },
      { tipo: "codigo", ref: "src/app.ts:101" },
      { tipo: "codigo", ref: "src/app.ts:20-10" },
      { tipo: "codigo", ref: "src/missing.ts:1" },
      { tipo: "snapshot", tag: "S_9" },
      { tipo: "snapshot", tag: "S_1", campo: "resumen.sillas" },
      { tipo: "diff", de: "S_1", a: "S_3" },
      { tipo: "diff", de: "S_0", a: "S_1", cambio: "cuentas[id=otra]" },
      { tipo: "diff", de: "S_1", a: "S_0" },
      { tipo: "diff", de: "S_8", a: "S_9" },
      { tipo: "diff", de: "S_0", a: "S_1", cambio: "captured_at" },
      { tipo: "diff", de: "S_1", a: "S_2" },
    ];
    const at = "acta.json → fichas[F1].promesas[F1.a].evidencias";
    expect(problemsOf(withEvidence(evidencias))).toEqual([
      `${at}[0]: la captura capturas/no.png no existe o no es una imagen normal dentro del ensayo`,
      `${at}[1]: src/app.ts:101 apunta más allá del final de src/app.ts (100 líneas)`,
      `${at}[2]: el rango de src/app.ts:20-10 va hacia atrás`,
      `${at}[3]: src/missing.ts no existe en el repositorio`,
      `${at}[4]: falta snapshots/S_9.json: ejecuta paperfolk snapshot S_9`,
      `${at}[5]: el snapshot S_1 no contiene «resumen.sillas»`,
      `${at}[6]: falta snapshots/S_3.json`,
      `${at}[7]: el diff S_0 → S_1 no tiene ningún cambio en «cuentas[id=otra]»: cambia «cuentas[id=t].mesas[id=1]», «resumen.mesas»`,
      `${at}[8]: S_1 no es anterior a S_0: un diff va del snapshot previo al siguiente`,
      `${at}[9]: falta snapshots/S_8.json y snapshots/S_9.json`,
      `${at}[10]: el diff S_0 → S_1 no tiene ningún cambio en «captured_at»: cambia «cuentas[id=t].mesas[id=1]», «resumen.mesas»`,
      `${at}[11]: falta snapshots/diff-S_1-S_2.txt: ejecuta paperfolk snapshot S_2 --diff S_1`,
    ]);
  });

  it("needs producto.repo to verify code references", () => {
    const sinRepo: Ensayo = { ...ensayo, producto: { nombre: "Comanda", revision: "main@1" } };
    const value = { ...withEvidence([{ tipo: "codigo", ref: "src/app.ts:1" }]), ensayo: sinRepo };
    expect(problemsOf(value)[0]).toContain(
      "declara producto.repo (o producto.repos) en ensayo.yaml para comprobar src/app.ts",
    );
  });

  it("resolves a prefixed path against the matching repo of producto.repos", () => {
    const producto = { nombre: "Winerim", revision: "main@1", repos: { backend: "../be" } };
    const multi: Ensayo = { ...ensayo, producto };
    const seen: string[] = [];
    const codeLines = (repo: string, ruta: string) => {
      seen.push(`${repo}|${ruta}`);
      return ruta === "src/app.ts" ? 100 : null;
    };
    const value = {
      ...withEvidence([
        { tipo: "codigo", ref: "backend/src/app.ts:10" },
        { tipo: "codigo", ref: "web/src/app.ts:1" },
        { tipo: "codigo", ref: "README:1" },
      ]),
      ensayo: multi,
      probe: { ...probe, codeLines },
    };
    const at = "acta.json → fichas[F1].promesas[F1.a].evidencias";
    expect(problemsOf(value)).toEqual([
      `${at}[1]: web/src/app.ts no empieza por un repositorio de producto.repos (backend/…)`,
      `${at}[2]: README no empieza por un repositorio de producto.repos (backend/…)`,
    ]);
    expect(seen).toEqual(["../be|src/app.ts"]);
    expect(repoDe(multi.producto, "backend/x/y.ts")).toEqual({ repo: "../be", ruta: "x/y.ts" });
  });

  it("rejects a promise outcome without evidence at validation time", () => {
    const problems = problemsOf(withEvidence([]));
    expect(problems[0]).toContain("hace falta al menos una evidencia");
  });
});

describe("checkActa · findings and side sections", () => {
  const hallazgo = (extra: Record<string, unknown>) => ({
    id: "H1",
    titulo: "Algo",
    ficha: "F1",
    area: "producto",
    gravedad: "friccion",
    evidencias: [captura],
    ...extra,
  });

  it("accepts findings tied to a promise and side sections tied to fichas", () => {
    const value = acta({
      hallazgos: [hallazgo({ promesa: "F1.a" }), hallazgo({ id: "H2" })],
      descartados: [
        { titulo: "Cookie", tipo: "artefacto_entorno", motivo: "localhost", ficha: "F1" },
      ],
      no_ensayado: [{ texto: "Offline", motivo: "sin red" }],
    });
    expect(problemsOf(input({ acta: value }))).toEqual([]);
  });

  it("rejects repeated, unknown or unproven findings and unknown fichas elsewhere", () => {
    const value = acta({
      hallazgos: [
        hallazgo({}),
        hallazgo({ evidencias: [{ tipo: "captura", ruta: "capturas/no.png" }] }),
        hallazgo({ id: "H3", ficha: "F9" }),
        hallazgo({ id: "H4", promesa: "F1.z" }),
      ],
      descartados: [{ titulo: "x", tipo: "falso_positivo", motivo: "y", ficha: "F7" }],
      no_ensayado: [{ texto: "x", motivo: "y", ficha: "F8" }],
    });
    expect(problemsOf(input({ acta: value }))).toEqual([
      "acta.json → hallazgos[H1]: hallazgo repetido",
      "acta.json → hallazgos[H1].evidencias[0]: la captura capturas/no.png no existe o no es una imagen normal dentro del ensayo",
      "acta.json → hallazgos[H3]: la ficha F9 no existe",
      "acta.json → hallazgos[H4]: la ficha F1 no declara la promesa F1.z",
      "acta.json → descartados[0]: la ficha F7 no existe",
      "acta.json → no_ensayado[0]: la ficha F8 no existe",
    ]);
  });

  it("rejects a finding without evidence", () => {
    const problems = problemsOf(
      input({ acta: acta({ hallazgos: [hallazgo({ evidencias: [] })] }) }),
    );
    expect(problems[0]).toBe(
      "acta.json → hallazgos[0].evidencias: hace falta al menos una evidencia",
    );
  });
});

describe("helpers", () => {
  it("parses code references", () => {
    expect(parseCodeRef("a/b.ts:12")).toEqual({ file: "a/b.ts", start: 12, end: 12 });
    expect(parseCodeRef("a/b.ts:12-20")).toEqual({ file: "a/b.ts", start: 12, end: 20 });
  });

  it("finds dotted fields in data and text in text snapshots", () => {
    expect(hasField({ a: { b: 0 } }, "a.b")).toBe(true);
    expect(hasField({ a: null }, "a.b")).toBe(false);
    expect(hasField({ a: 1 }, "a.b")).toBe(false);
    expect(hasField({}, "toString")).toBe(false);
    expect(hasField("mesas: 8", "mesas")).toBe(true);
  });
});
