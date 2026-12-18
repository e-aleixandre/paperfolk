import { describe, expect, it } from "vitest";
import { calcularVeredicto, exitFor, type Resultado } from "../../src/core/verdict.js";

const promesa = (id: string, critica = true) => ({ id, texto: `Promesa ${id}`, critica });
const ev = [{ tipo: "captura" as const, ruta: "capturas/x.png" }];

const verificada = (id: string, critica = true): Resultado => ({
  promesa: promesa(id, critica),
  acta: { id, estado: "verificada", evidencias: ev },
});
const fallida = (
  id: string,
  bloqueo: "producto" | "oferta" | "entrega",
  critica = true,
): Resultado => ({
  promesa: promesa(id, critica),
  acta: { id, estado: "fallida", bloqueo, evidencias: ev },
});
const noEnsayada = (id: string, critica = true): Resultado => ({
  promesa: promesa(id, critica),
  acta: { id, estado: "no_ensayada", motivo: "sin canal" },
});
const configurada = (id: string, critica = true): Resultado => ({
  promesa: promesa(id, critica),
  acta: {
    id,
    estado: "tras_intervencion",
    intervencion: { tipo: "configuracion_entrega", descripcion: "Rellenar el teléfono" },
    evidencias: ev,
  },
});
const rescatada = (id: string, critica = true): Resultado => ({
  promesa: promesa(id, critica),
  acta: {
    id,
    estado: "tras_intervencion",
    intervencion: {
      tipo: "rescate",
      descripcion: "Soporte creó el plano",
      bloqueo_original: "producto",
    },
    evidencias: ev,
  },
});

describe("calcularVeredicto", () => {
  it("delivers only when every critical promise is verified with no condition", () => {
    const result = calcularVeredicto([verificada("a"), verificada("b")], []);
    expect(result).toEqual({
      veredicto: "entregar",
      motivos: [],
      bloqueos: [],
      sinBase: [],
      condiciones: [],
    });
  });

  it("does not deliver when a critical promise failed on product or offer", () => {
    expect(calcularVeredicto([fallida("a", "producto")], []).veredicto).toBe("no_entregar");
    const offer = calcularVeredicto([verificada("x"), fallida("a", "oferta")], []);
    expect(offer.veredicto).toBe("no_entregar");
    expect(offer.motivos).toEqual(["«Promesa a» (a) falló: bloqueo de oferta"]);
  });

  it("has no basis when a critical promise was not rehearsed (BiteRim F3)", () => {
    const result = calcularVeredicto([verificada("margen"), noEnsayada("desviacion")], ["guía"]);
    expect(result.veredicto).toBe("sin_base_para_decidir");
    expect(result.motivos).toEqual(["«Promesa desviacion» (desviacion) no se ensayó: sin canal"]);
    expect(result.condiciones).toEqual(["guía"]);
  });

  it("has no basis when a critical promise failed on delivery and no remedy was proven", () => {
    const result = calcularVeredicto([fallida("a", "entrega")], []);
    expect(result.veredicto).toBe("sin_base_para_decidir");
    expect(result.motivos[0]).toContain("remedio no se ha probado");
  });

  it("delivers with help when the only fix is a proven delivery setup (TableRim F3)", () => {
    const result = calcularVeredicto(
      [configurada("grupo-9"), verificada("rgpd"), noEnsayada("avisos", false)],
      [],
    );
    expect(result).toEqual({
      veredicto: "entregar_con_ayuda",
      motivos: [],
      bloqueos: [],
      sinBase: [],
      condiciones: ["Rellenar el teléfono"],
    });
  });

  it("delivers with help when the record states delivery conditions", () => {
    expect(calcularVeredicto([verificada("a")], ["Guía de 3 pasos"]).veredicto).toBe(
      "entregar_con_ayuda",
    );
  });

  it("keeps the original block when a critical promise only worked after a rescue (TableRim F1)", () => {
    const result = calcularVeredicto([rescatada("plano"), verificada("horario")], []);
    expect(result.veredicto).toBe("no_entregar");
    expect(result.motivos[0]).toContain("tras un rescate; sigue el bloqueo de producto");
  });

  it("lets a proven block win over missing proof and lists blocks first", () => {
    const result = calcularVeredicto([noEnsayada("a"), fallida("b", "producto")], []);
    expect(result.veredicto).toBe("no_entregar");
    expect(result.motivos).toHaveLength(2);
    expect(result.motivos[0]).toContain("(b)");
    expect(result.bloqueos).toEqual([result.motivos[0]]);
    expect(result.sinBase).toEqual([result.motivos[1]]);
  });

  it("ignores non-critical failures, rescues and gaps, but keeps their delivery setups", () => {
    const result = calcularVeredicto(
      [
        verificada("a"),
        fallida("b", "producto", false),
        fallida("c", "entrega", false),
        rescatada("d", false),
        noEnsayada("e", false),
        configurada("f", false),
      ],
      [],
    );
    expect(result).toEqual({
      veredicto: "entregar_con_ayuda",
      motivos: [],
      bloqueos: [],
      sinBase: [],
      condiciones: ["Rellenar el teléfono"],
    });
  });
});

describe("exitFor", () => {
  it("is 1 with any no_entregar, 3 with any sin_base, else 0", () => {
    expect(exitFor(["entregar", "no_entregar", "sin_base_para_decidir"])).toBe(1);
    expect(exitFor(["entregar_con_ayuda", "sin_base_para_decidir"])).toBe(3);
    expect(exitFor(["entregar", "entregar_con_ayuda"])).toBe(0);
  });
});
