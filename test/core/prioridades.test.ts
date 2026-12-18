import { describe, expect, it } from "vitest";
import { prioridades } from "../../src/core/prioridades.js";
import type { Acta } from "../../src/core/schemas.js";
import { configurada, evaluada, falla, ok, rescate, sinEnsayar } from "./evaluadas.js";

const hallazgo = (
  id: string,
  ficha: string,
  promesa: string,
  extra: Partial<Acta["hallazgos"][number]> = {},
): Acta["hallazgos"][number] => ({
  id,
  titulo: `Hallazgo ${id}`,
  ficha,
  promesa,
  area: "producto",
  gravedad: "bloqueante",
  tras_intervencion: false,
  evidencias: [{ tipo: "captura", ruta: "capturas/ok.png" }],
  ...extra,
});

describe("prioridades («Qué arreglar primero»)", () => {
  it("orders by level, then area, and names the finding behind each block", () => {
    const f1 = evaluada(
      "F1",
      [
        { id: "a", acta: sinEnsayar },
        { id: "b", acta: falla("oferta") },
        { id: "c", acta: falla("producto") },
        { id: "d", acta: falla("entrega") },
        { id: "e", acta: rescate },
        { id: "f", acta: ok },
        { id: "g", acta: falla("producto"), critica: false },
        { id: "h", acta: configurada },
      ],
      ["Guía de alta"],
    );
    const hallazgos = [
      hallazgo("H1", "F1", "c"),
      hallazgo("H2", "F1", "c", { titulo: "Hallazgo H1" }),
      hallazgo("H3", "F1", "b", { gravedad: "friccion", area: "oferta" }),
    ];
    expect(prioridades([f1], hallazgos)).toEqual([
      {
        nivel: "no_entregar",
        titulo: "Hallazgo H1",
        fichas: ["F1"],
        area: "producto",
        promesa: "c",
      },
      { nivel: "no_entregar", titulo: "Promesa b", fichas: ["F1"], area: "oferta", promesa: "b" },
      { nivel: "no_entregar", titulo: "Promesa e", fichas: ["F1"], area: "oferta", promesa: "e" },
      {
        nivel: "sin_base_para_decidir",
        titulo: "Promesa d",
        fichas: ["F1"],
        area: "entrega",
        promesa: "d",
      },
      {
        nivel: "sin_base_para_decidir",
        titulo: "Sin ensayar: Promesa a",
        fichas: ["F1"],
        area: null,
        promesa: "a",
      },
      {
        nivel: "entregar_con_ayuda",
        titulo: "Rellenar el teléfono",
        fichas: ["F1"],
        area: "entrega",
        promesa: null,
      },
      {
        nivel: "entregar_con_ayuda",
        titulo: "Guía de alta",
        fichas: ["F1"],
        area: "entrega",
        promesa: null,
      },
    ]);
  });

  it("merges the same problem found in several customers", () => {
    const f1 = evaluada("F1", [{ id: "a", acta: falla("producto") }]);
    const f2 = evaluada("F2", [{ id: "a", acta: falla("producto") }]);
    const found = [
      hallazgo("H1", "F1", "a", { titulo: "Alta sin precio" }),
      hallazgo("H2", "F2", "a", { titulo: "Alta sin precio" }),
    ];
    expect(prioridades([f1, f2], found)).toEqual([
      {
        nivel: "no_entregar",
        titulo: "Alta sin precio",
        fichas: ["F1", "F2"],
        area: "producto",
        promesa: "a",
      },
    ]);
  });

  it("is empty when nothing decides against a plain delivery", () => {
    expect(prioridades([evaluada("F1", [{ id: "a", acta: ok }])], [])).toEqual([]);
  });
});
