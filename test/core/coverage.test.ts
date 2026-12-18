import { describe, expect, it } from "vitest";
import { cobertura, type Ensayado, huecos, porcentaje } from "../../src/core/coverage.js";
import { renderMapa } from "../../src/core/mapa-html.js";
import { type Mapa, MapaSchema } from "../../src/core/schemas.js";
import { configurada, evaluada, falla, ok, rescate, sinEnsayar } from "./evaluadas.js";

const cap = (id: string, extra: Partial<Mapa["capacidades"][number]> = {}) => ({
  id,
  dominio: id.startsWith("sala") ? "Sala" : "Carta <b>",
  titulo: `Capacidad ${id}`,
  critica: true,
  ensayable: true,
  ...extra,
});

const mapa: Mapa = {
  version: 1,
  producto: "Winerim",
  revision: "main@1",
  capacidades: [
    cap("carta.alta"),
    cap("carta.precio", { critica: false }),
    cap("carta.qr"),
    cap("sala.agotar"),
    cap("sala.avisos", { ensayable: false, motivo_no_ensayable: "sin WhatsApp" }),
    cap("sala.reloj", { ensayable: false, motivo_no_ensayable: "sin reloj" }),
    cap("sala.mesa"),
    cap("sala.nueva", { critica: false }),
  ],
};

const fallo: Ensayado = {
  nombre: "ensayos/lanzamiento",
  revision: "main@1",
  acta: "ensayos/lanzamiento/acta.html",
  avisos: ["web tiene 1 archivo con cambios sin commit"],
  fichas: [
    evaluada("F1", [
      { id: "F1.alta", capacidad: "carta.alta", acta: falla("producto") },
      { id: "F1.precio", capacidad: "carta.precio", acta: ok },
      { id: "F1.libre", acta: ok },
      { id: "F1.mesa", capacidad: "sala.mesa", acta: configurada },
      { id: "F1.reloj", capacidad: "sala.reloj", acta: ok },
    ]),
  ],
};

const limpio: Ensayado = {
  nombre: "ensayos/feature",
  revision: "main@2",
  acta: null,
  avisos: [],
  fichas: [
    evaluada("F1", [
      { id: "F1.alta", capacidad: "carta.alta", acta: ok },
      { id: "F1.precio", capacidad: "carta.precio", acta: sinEnsayar },
      { id: "F1.qr", capacidad: "carta.qr", acta: ok },
      { id: "F1.agotar", capacidad: "sala.agotar", acta: ok },
      { id: "F1.agotar2", capacidad: "sala.agotar", acta: sinEnsayar },
      { id: "F1.avisos", capacidad: "sala.avisos", acta: sinEnsayar },
    ]),
  ],
};

describe("cobertura", () => {
  const result = cobertura(mapa, [fallo, limpio]);
  if (!result.ok) throw new Error("fixture");

  it("separates coverage from success, and a failure is never approved", () => {
    const estados = Object.fromEntries(result.capacidades.map((c) => [c.capacidad.id, c.estado]));
    expect(estados).toEqual({
      "carta.alta": "fallida",
      "carta.precio": "parcial",
      "carta.qr": "verificada",
      "sala.agotar": "parcial",
      "sala.avisos": "no_ensayable",
      "sala.reloj": "verificada",
      "sala.mesa": "tras_intervencion",
      "sala.nueva": "sin_ensayar",
    });
    expect(result.resumen).toEqual({
      total: 8,
      aplicables: 7,
      cubiertas: 6,
      porEstado: {
        verificada: 2,
        tras_intervencion: 1,
        parcial: 2,
        fallida: 1,
        sin_ensayar: 1,
        no_ensayable: 1,
      },
    });
    expect(porcentaje(result.resumen.cubiertas, result.resumen)).toBe(85);
    expect(porcentaje(1, { ...result.resumen, aplicables: 0 })).toBe(0);
    // Bad news rounds up: one failure in 101 is never «0 %».
    expect(porcentaje(1, { ...result.resumen, aplicables: 101 }, true)).toBe(1);
    expect(porcentaje(1, { ...result.resumen, aplicables: 101 })).toBe(0);
    expect(porcentaje(5, { ...result.resumen, aplicables: 13 }, true)).toBe(38);
    expect(porcentaje(0, result.resumen, true)).toBe(0);
  });

  it("keeps conflicts, revisions and unlinked promises visible", () => {
    expect(result.capacidades[0]?.conflicto).toBe(true);
    expect(result.avisos).toEqual([
      "ensayos/lanzamiento: web tiene 1 archivo con cambios sin commit",
      "los ensayos no son de la misma revisión (main@1, main@2)",
      "mapa.yaml es de main@1 y hay ensayos de otra revisión",
      "carta.alta: unos ensayos la verifican y otros la ven fallar; cuenta fallida",
      "sala.reloj figura como no ensayable y sí se ensayó: revisa mapa.yaml",
      "1 promesa no enlaza con el mapa (sin capacidad:): no cuenta en la cobertura",
    ]);
    const two = cobertura({ version: 1, producto: "P", capacidades: mapa.capacidades }, [
      {
        ...limpio,
        fichas: [
          evaluada("F1", [
            { id: "a", acta: ok },
            { id: "b", acta: ok },
          ]),
        ],
      },
    ]);
    expect(two.ok && two.avisos).toEqual([
      "2 promesas no enlazan con el mapa (sin capacidad:): no cuentan en la cobertura",
    ]);
  });

  it("lists open gaps critical first: never tried, then failed", () => {
    expect(huecos(result.capacidades).map((c) => c.capacidad.id)).toEqual([
      "carta.alta",
      "sala.nueva",
    ]);
    const extra = cobertura({ ...mapa, capacidades: [cap("x", { critica: false }), cap("y")] }, [
      { ...limpio, fichas: [evaluada("F1", [{ id: "a", capacidad: "x", acta: falla("oferta") }])] },
    ]);
    expect(extra.ok && huecos(extra.capacidades).map((c) => c.capacidad.id)).toEqual(["y", "x"]);
  });
});

describe("cobertura · rescues", () => {
  it("counts a rescue as a failure and a gap, as the verdict does", () => {
    const rescued = cobertura({ version: 1, producto: "P", capacidades: [cap("a"), cap("b")] }, [
      {
        ...limpio,
        fichas: [
          evaluada("F1", [
            { id: "x", capacidad: "a", acta: rescate },
            { id: "y", capacidad: "b", acta: ok },
          ]),
          evaluada("F2", [{ id: "z", capacidad: "a", acta: ok }]),
        ],
      },
    ]);
    if (!rescued.ok) throw new Error("fixture");
    expect(rescued.capacidades.map((c) => [c.estado, c.conflicto])).toEqual([
      ["fallida", true],
      ["verificada", false],
    ]);
    expect(huecos(rescued.capacidades).map((c) => c.capacidad.id)).toEqual(["a"]);
    expect(renderMapa({ cobertura: rescued, version: "2" })).toContain(
      "x · rescatada (cuenta como fallida)",
    );
  });

  it("refuses a promise that cites a capability missing from the map", () => {
    const bad = cobertura(mapa, [
      { ...limpio, fichas: [evaluada("F2", [{ id: "F2.x", capacidad: "nope", acta: ok }])] },
    ]);
    expect(bad).toEqual({
      ok: false,
      problemas: [
        {
          donde: "ensayos/feature → F2 → F2.x",
          mensaje: "cita la capacidad «nope», que no existe en mapa.yaml",
        },
      ],
    });
  });
});

describe("renderMapa", () => {
  const result = cobertura(mapa, [fallo, limpio]);
  if (!result.ok) throw new Error("fixture");
  const page = renderMapa({ cobertura: result, version: "2.0.0" });

  it("is self-contained, escaped and states both numbers", () => {
    expect(page).not.toMatch(/<script|https?:\/\/|<link|@import/);
    expect(page).toContain("Carta &lt;b&gt;");
    expect(page).toContain("Cubierto el 85 % del producto; verificado el 28 %");
    expect(page).toContain("6 de 7 capacidades ensayables intentadas · 1 fallida (14 %)");
    expect(page).toContain('<span class="e-verificada" style="flex-grow:2"></span>');
    expect(page).toContain("Huecos pendientes · 2");
    expect(page).toContain("CONFLICTO");
    expect(page).toContain("sin WhatsApp");
    expect(page).toContain("Ningún ensayo la ha tocado todavía.");
    expect(page).toContain('<a href="ensayos/lanzamiento/acta.html">ensayos/lanzamiento</a>');
    expect(page).toContain("(ensayos/feature · F1)");
    expect(page).toContain("main@1</dd>");
    expect(page).toContain("de 2 actas íntegras");
  });

  it("covers the empty cases", () => {
    const solo = cobertura({ version: 1, producto: "P", capacidades: [cap("a")] }, [
      { ...limpio, fichas: [evaluada("F1", [{ id: "a", capacidad: "a", acta: ok }])] },
    ]);
    if (!solo.ok) throw new Error("fixture");
    const clean = renderMapa({ cobertura: solo, version: "2" });
    expect(clean).toContain("No queda ninguna capacidad ensayable sin intentar ni fallida.");
    expect(clean).not.toContain("<strong>Avisos</strong>");
    expect(clean).toContain("de 1 acta íntegra");
    expect(clean).toContain("main@2</dd>");
    const none = cobertura(
      {
        version: 1,
        producto: "P",
        capacidades: [cap("a", { ensayable: false, motivo_no_ensayable: "x" })],
      },
      [],
    );
    if (!none.ok) throw new Error("fixture");
    expect(renderMapa({ cobertura: none, version: "2" })).toContain(
      "Ninguna capacidad del mapa se puede ensayar en este entorno",
    );
  });
});

describe("MapaSchema", () => {
  it("needs a reason for what cannot be rehearsed, and unique ids", () => {
    const parse = (capacidades: unknown[]) =>
      MapaSchema.safeParse({ version: 1, producto: "P", capacidades }).error?.issues.map(
        (i) => i.message,
      );
    expect(parse([cap("a")])).toBe(undefined);
    expect(parse([cap("a", { ensayable: false })])).toEqual([
      "una capacidad no ensayable tiene que decir por qué (motivo_no_ensayable)",
    ]);
    expect(parse([cap("a", { motivo_no_ensayable: "x" })])).toEqual([
      "motivo_no_ensayable solo vale con ensayable: false",
    ]);
    expect(parse([cap("a"), cap("a")])).toEqual(["capacidad repetida: a"]);
  });
});
