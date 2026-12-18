import { describe, expect, it } from "vitest";
import { checkActa, type FichaEvaluada } from "../../src/core/check.js";
import { gemelaNoEnsayada } from "../../src/core/coherence.js";
import {
  acta,
  captura,
  ficha,
  input,
  manifest,
  probe,
  problemsOf,
  seal,
  snap,
  snapshots,
} from "./base.js";

describe("checkActa · findings agree with promises", () => {
  const blocked = (gravedad: string, estado: Record<string, unknown>, area = "producto") =>
    acta(
      {
        hallazgos: [
          {
            id: "H1",
            titulo: "x",
            ficha: "F1",
            promesa: "F1.a",
            area,
            gravedad,
            evidencias: [captura],
          },
        ],
      },
      {
        promesas: [
          { id: "F1.a", ...estado },
          { id: "F1.b", estado: "no_ensayada", motivo: "x" },
        ],
      },
    );

  it("does not let a blocking finding sit on a verified or unrehearsed promise", () => {
    const verified = problemsOf(
      input({ acta: blocked("bloqueante", { estado: "verificada", evidencias: [captura] }) }),
    );
    expect(verified).toEqual([
      "acta.json → hallazgos[H1]: bloquea F1.a, pero esa promesa está «verificada»: un bloqueo exige fallida o tras_intervencion",
    ]);
    const gap = problemsOf(
      input({ acta: blocked("bloqueante", { estado: "no_ensayada", motivo: "x" }) }),
    );
    expect(gap[0]).toContain("esa promesa está «no_ensayada»");
    const failed = checkActa(
      input({
        acta: blocked("bloqueante", {
          estado: "fallida",
          bloqueo: "producto",
          evidencias: [captura],
        }),
      }),
    );
    expect(failed.ok && failed.exit).toBe(1);
    expect(
      problemsOf(
        input({ acta: blocked("friccion", { estado: "verificada", evidencias: [captura] }) }),
      ),
    ).toEqual([]);
  });

  it("requires a blocking finding to name the promise it blocks", () => {
    const value = acta({
      hallazgos: [
        {
          id: "H1",
          titulo: "x",
          ficha: "F1",
          area: "producto",
          gravedad: "bloqueante",
          evidencias: [captura],
        },
      ],
    });
    expect(problemsOf(input({ acta: value }))[0]).toBe(
      "acta.json → hallazgos[0].promesa: un hallazgo bloqueante tiene que decir qué promesa bloquea",
    );
  });

  it("does not deliver plainly a customer with delivery findings", () => {
    const finding = {
      id: "H1",
      titulo: "Falta guía",
      ficha: "F1",
      area: "entrega",
      gravedad: "friccion",
      evidencias: [captura],
    };
    expect(problemsOf(input({ acta: acta({ hallazgos: [finding] }) }))).toEqual([
      "acta.json → fichas[F1]: tiene hallazgos de entrega (H1): escribe la guía o configuración en condiciones_entrega",
    ]);
    const helped = checkActa(
      input({ acta: acta({ hallazgos: [finding] }, { condiciones_entrega: ["Guía"] }) }),
    );
    expect(helped.ok && helped.fichas[0]?.calculo.veredicto).toBe("entregar_con_ayuda");
  });
});

describe("checkActa · timeline of the rehearsal", () => {
  it("refuses snapshots taken before the first seal", () => {
    const early = [snap("S_0", {}, { taken_at: "2026-12-18T07:59:59.000Z" })];
    expect(problemsOf(input({ probe: { ...probe, snapshots: early } }))).toEqual([
      "snapshots/S_0.json: se tomó antes del primer sello (2026-12-18T08:00:00.000Z): sin sello previo no hay ceguera que acreditar; repite el ensayo sellando antes",
    ]);
    const history = [
      {
        sealed_at: "2026-12-18T07:00:00.000Z",
        files: manifest,
        cambios: [],
        snapshots_previos: [],
      },
    ];
    expect(
      problemsOf(input({ seal: { ...seal, history }, probe: { ...probe, snapshots: early } })),
    ).toEqual([]);
  });

  it("requires an intervention snapshot to be owned up to in the acta", () => {
    const rescued = [...snapshots, snap("S_1b", {}, { after_intervention: true })];
    expect(problemsOf(input({ probe: { ...probe, snapshots: rescued } }))).toEqual([
      "acta.json: S_1b se tomó TRAS_INTERVENCION, pero ninguna promesa ni hallazgo está marcado tras_intervencion",
    ]);
    const finding = {
      id: "H1",
      titulo: "x",
      ficha: "F1",
      area: "producto",
      gravedad: "friccion",
      tras_intervencion: true,
      evidencias: [captura],
    };
    expect(
      problemsOf(
        input({ acta: acta({ hallazgos: [finding] }), probe: { ...probe, snapshots: rescued } }),
      ),
    ).toEqual([]);
    const promesas = [
      {
        id: "F1.a",
        estado: "tras_intervencion",
        intervencion: { tipo: "configuracion_entrega", descripcion: "Teléfono" },
        evidencias: [captura],
      },
      { id: "F1.b", estado: "no_ensayada", motivo: "x" },
    ];
    expect(
      problemsOf(input({ acta: acta({}, { promesas }), probe: { ...probe, snapshots: rescued } })),
    ).toEqual([]);
  });

  it("warns, in the acta, about a changed reader and every re-seal", () => {
    const readers = [
      snap("S_0", {}, { reader_sha256: { "snapshot.sh": "a".repeat(64) } }),
      snap("S_1", {}),
    ];
    const history = [
      {
        sealed_at: seal.sealed_at,
        files: manifest,
        cambios: ["fichas/f1.yaml cambió después de sellar"],
        snapshots_previos: ["S_0", "S_1"],
      },
      { sealed_at: seal.sealed_at, files: manifest, cambios: [], snapshots_previos: [] },
    ];
    const result = checkActa(
      input({ seal: { ...seal, history }, probe: { ...probe, snapshots: readers } }),
    );
    expect(result.ok && result.avisos).toEqual([
      "el lector de estado cambió entre snapshots no citados",
      "se volvió a sellar con S_0, S_1 ya tomados: fichas/f1.yaml cambió después de sellar",
      "se volvió a sellar antes del primer snapshot",
    ]);
  });
});

describe("checkActa · comparable readers and single listings", () => {
  it("refuses a record that cites snapshots read by different readers", () => {
    const other = { reader_sha256: { "snapshot.sh": "a".repeat(64) } };
    const snapshots = [
      snap("S_0", { n: 1 }, other),
      snap("S_1", { n: 2 }, { taken_at: "2026-12-18T08:20:00.000Z" }),
      snap("S_2", { n: 3 }, { taken_at: "2026-12-18T08:30:00.000Z" }),
    ];
    const hallazgos = [
      {
        id: "H1",
        titulo: "x",
        ficha: "F1",
        area: "producto",
        gravedad: "friccion",
        evidencias: [{ tipo: "snapshot", tag: "S_2" }],
      },
    ];
    const value = input({
      acta: acta(
        { hallazgos },
        {
          promesas: [
            {
              id: "F1.a",
              estado: "verificada",
              evidencias: [{ tipo: "diff", de: "S_0", a: "S_1" }],
            },
            { id: "F1.b", estado: "no_ensayada", motivo: "x" },
          ],
        },
      ),
      probe: { ...probe, snapshots, diffFile: () => true },
    });
    expect(problemsOf(value)).toEqual([
      "snapshots/: el lector de estado cambió entre snapshots citados (S_0 | S_1, S_2): los diffs entre lectores distintos no prueban nada; repite las lecturas con el mismo lector",
    ]);
  });

  it("warns when no_ensayado repeats an unrehearsed promise word for word", () => {
    const value = input({
      acta: acta({
        no_ensayado: [
          { texto: "Avisos", motivo: "sin canal" },
          { texto: "Avisos", motivo: "sin canal", ficha: "F1" },
          { texto: "Reserva un grupo", motivo: "x", ficha: "F1" },
        ],
      }),
    });
    const result = checkActa(value);
    const aviso =
      "«Avisos» está en no_ensayado y ya es una promesa no_ensayada de F1: el acta la muestra una vez";
    expect(result.ok ? result.avisos : result.problemas).toEqual([aviso, aviso]);
    if (!result.ok) return;
    const other = { ...result.fichas[0], ficha: { ...ficha, id: "F2" } } as FichaEvaluada;
    expect(gemelaNoEnsayada({ texto: "Avisos", motivo: "x", ficha: "F1" }, [other])).toBe(
      undefined,
    );
  });
});

describe("checkActa · blocks and interventions keep their meaning", () => {
  const finding = (area: string, estado: Record<string, unknown>) => {
    const hallazgos = [
      {
        id: "H1",
        titulo: "x",
        ficha: "F1",
        promesa: "F1.a",
        area,
        gravedad: "bloqueante",
        evidencias: [captura],
      },
    ];
    const promesas = [
      { id: "F1.a", ...estado },
      { id: "F1.b", estado: "no_ensayada", motivo: "x" },
    ];
    return problemsOf(input({ acta: acta({ hallazgos }, { promesas }) }));
  };
  const fallida = (bloqueo: string) => ({ estado: "fallida", bloqueo, evidencias: [captura] });
  const tras = (intervencion: Record<string, unknown>) => ({
    estado: "tras_intervencion",
    intervencion: { descripcion: "x", ...intervencion },
    evidencias: [captura],
  });

  it("requires a product or offer block to match the promise's block", () => {
    expect(finding("producto", fallida("entrega"))).toEqual([
      "acta.json → hallazgos[H1]: es un bloqueo de producto, pero F1.a figura como bloqueo de entrega: iguala el área o corrige el estado",
    ]);
    expect(finding("producto", tras({ tipo: "configuracion_entrega" }))[0]).toContain(
      "figura como bloqueo de entrega",
    );
    expect(finding("oferta", tras({ tipo: "rescate", bloqueo_original: "producto" }))[0]).toContain(
      "es un bloqueo de oferta",
    );
    expect(finding("oferta", tras({ tipo: "rescate", bloqueo_original: "oferta" }))).toEqual([]);
    expect(finding("producto", fallida("producto"))).toEqual([]);
  });

  it("accepts a delivery block on any failed or intervened promise", () => {
    expect(finding("entrega", fallida("producto"))).toEqual([]);
    expect(finding("entrega", tras({ tipo: "configuracion_entrega" }))).toEqual([]);
  });

  it("does not let a snapshot holding the Regidor's changes prove a verified promise", () => {
    const rescued = [
      ...snapshots,
      snap(
        "S_1b",
        { cuentas: [1] },
        { taken_at: "2026-12-18T08:40:00.000Z", after_intervention: true },
      ),
    ];
    const owned = {
      id: "H9",
      titulo: "x",
      ficha: "F1",
      area: "producto",
      gravedad: "friccion",
      tras_intervencion: true,
      evidencias: [captura],
    };
    const verified = (evidencias: unknown[]) =>
      problemsOf(
        input({
          acta: acta(
            { hallazgos: [owned] },
            {
              promesas: [
                { id: "F1.a", estado: "verificada", evidencias },
                { id: "F1.b", estado: "no_ensayada", motivo: "x" },
              ],
            },
          ),
          probe: { ...probe, snapshots: rescued, diffFile: () => true },
        }),
      );
    expect(verified([{ tipo: "diff", de: "S_1", a: "S_1b" }])).toEqual([
      "acta.json → fichas[F1].promesas[F1.a]: S_1b recoge la intervención del Regidor y no prueba lo que hizo el cliente: cita un diff que empiece en S_1b o marca la promesa tras_intervencion",
    ]);
    expect(verified([{ tipo: "snapshot", tag: "S_1b" }])).toHaveLength(1);
    expect(verified([{ tipo: "snapshot", tag: "S_1" }, captura])).toEqual([]);
  });
});
