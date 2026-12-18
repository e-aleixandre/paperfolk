import { describe, expect, it } from "vitest";
import { type ActaModel, renderActa } from "../../src/core/acta-html.js";
import type { FichaEvaluada } from "../../src/core/check.js";
import type { Acta, Seal } from "../../src/core/schemas.js";
import { ensayo } from "./base.js";
import { evaluada, falla, ok, sinEnsayar } from "./evaluadas.js";

// The executive top of the acta: what to fix first, reasons by level, and
// secondary detail folded with native <details> (no script).

const seal: Seal = {
  paperfolk_seal: 1,
  sealed_at: "2026-12-18T08:00:00.000Z",
  files: {},
  history: [],
};
const captura = { tipo: "captura", ruta: "capturas/ok.png" } as const;

function render(fichas: FichaEvaluada[], extra: Partial<Acta> = {}): string {
  const acta: Acta = {
    version: 1,
    fichas: fichas.map((f) => f.acta),
    hallazgos: [],
    descartados: [],
    no_ensayado: [],
    ...extra,
  };
  const model: ActaModel = { ensayo, seal, acta, fichas, avisos: [], base: "", version: "2" };
  return renderActa(model);
}

const friccion = (id: string): Acta["hallazgos"][number] => ({
  id,
  titulo: `Cuesta ${id}`,
  ficha: "F1",
  area: "producto",
  gravedad: "friccion",
  tras_intervencion: false,
  evidencias: [captura],
});

describe("Qué arreglar primero", () => {
  it("shows at most five items, worst first, and points to the rest", () => {
    const lineas = ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({
      id,
      acta: falla("producto"),
    }));
    const page = render([evaluada("F1", [...lineas, { id: "h", acta: sinEnsayar }])]);
    const top = page.slice(page.indexOf('class="primero"'), page.indexOf('id="clientes"'));
    expect(top.match(/<li>/g)).toHaveLength(5);
    expect(top).toContain(
      '<span class="niv no_entregar">Bloquea</span><span><strong>Promesa a</strong><small>F1 · Producto · a</small>',
    );
    expect(top).toContain('Y 3 más en <a href="#clientes">la tabla por cliente</a>.');
    expect(page.indexOf("Qué arreglar primero")).toBeLessThan(page.indexOf("Un cliente por fila"));
  });

  it("says plainly when nothing blocks", () => {
    const page = render([evaluada("F1", [{ id: "a", acta: ok }])]);
    expect(page).toContain("Nada bloquea la entrega en lo ensayado.");
    expect(page).not.toContain('class="mas"');
  });

  it("labels the deciding reasons apart from the secondary ones", () => {
    const blocked = render([
      evaluada("F1", [
        { id: "a", acta: falla("oferta") },
        { id: "b", acta: sinEnsayar },
      ]),
    ]);
    expect(blocked).toContain(
      '<p class="nivel">Decide</p><ul class="motivos"><li>«Promesa a» (a) falló',
    );
    expect(blocked).toContain('<p class="nivel">Además, sin base para decidir</p>');
    const noBase = render([evaluada("F1", [{ id: "b", acta: sinEnsayar }])]);
    expect(noBase).toContain(
      '<p class="nivel">Decide</p><ul class="motivos"><li>«Promesa b» (b) no se ensayó',
    );
    expect(noBase).toContain(
      '<span class="niv sin_base_para_decidir">Sin base</span><span><strong>Sin ensayar: Promesa b</strong><small>F1 · b</small>',
    );
  });
});

describe("folded detail", () => {
  it("folds frictions and discarded candidates under <details>, keeping blocks in view", () => {
    const page = render([evaluada("F1", [{ id: "a", acta: ok }])], {
      hallazgos: [friccion("H1"), friccion("H2")],
      descartados: [{ titulo: "Cookie", tipo: "artefacto_entorno", motivo: "localhost" }],
    });
    expect(page).toContain("Hallazgos confirmados · 0 bloqueantes");
    expect(page).toContain("Ningún hallazgo bloquea una promesa.");
    expect(page).toContain(
      '<details class="plegado"><summary>2 fricciones (cuestan, pero la promesa se cumple)</summary>',
    );
    expect(page).toContain(
      '<details class="plegado"><summary>1 candidato descartado (no suben el veredicto)</summary>',
    );
    expect(page).not.toMatch(/<script/);
  });

  it("has nothing to fold when every finding blocks", () => {
    const bloqueante = { ...friccion("H1"), gravedad: "bloqueante" as const, promesa: "a" };
    const page = render([evaluada("F1", [{ id: "a", acta: falla("producto") }])], {
      hallazgos: [bloqueante],
    });
    expect(page).toContain("Hallazgos confirmados · 1 bloqueante");
    expect(page).not.toContain("fricci");
  });

  it("lists an unrehearsed promise once even if no_ensayado repeats it", () => {
    const page = render([evaluada("F1", [{ id: "a", acta: sinEnsayar }])], {
      no_ensayado: [
        { texto: "Promesa a", motivo: "sin canal", ficha: "F1" },
        { texto: "Modo offline", motivo: "sin red" },
      ],
    });
    expect(page.match(/<strong>Promesa a<\/strong>/g)).toHaveLength(1);
    expect(page).toContain("<strong>Modo offline</strong>");
  });
});
