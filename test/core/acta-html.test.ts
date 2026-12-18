import { describe, expect, it } from "vitest";
import { type ActaModel, peor, renderActa, titular } from "../../src/core/acta-html.js";
import { checkActa } from "../../src/core/check.js";
import { escapeHtml, hrefTo, html } from "../../src/core/html.js";
import type { Ensayo, Ficha } from "../../src/core/schemas.js";

const ensayo: Ensayo = {
  version: 1,
  producto: { nombre: "Comanda <b>", revision: "main@1", repo: "repo" },
  zona_horaria: "Europe/Madrid",
  snapshot: {
    command: ["x"],
    timeout_seconds: 60,
    format: "json",
    read_only: true,
    read_only_how: "solo lectura de verdad",
    ignore_fields: [],
  },
  desmontaje: [],
};

const XSS = `<img src=x onerror="alert(1)">`;

const ficha: Ficha = {
  version: 1,
  id: "F1",
  cliente: `Taberna ${XSS}`,
  perfil: "precargada",
  punto_de_partida: "lista",
  roles: [{ rol: "dueña", dispositivo: "escritorio" }],
  promesas: [
    { id: "F1.a", texto: `Grupo ${XSS}`, critica: true },
    { id: "F1.b", texto: "Alergias", critica: true },
    { id: "F1.c", texto: "Avisos", critica: false },
    { id: "F1.d", texto: "Plano", critica: false },
    { id: "F1.e", texto: "CRM", critica: false },
  ],
  dia_1: ["x"],
  dia_2: [],
};

const files = { "ensayo.yaml": "a".repeat(64) };
const seal = { paperfolk_seal: 1, sealed_at: "2026-12-18T08:41:07.000Z", files };
const captura = { tipo: "captura", ruta: "capturas/F1/14+grupo.png" };

const actaValue = {
  version: 1,
  fichas: [
    {
      id: "F1",
      resumen: `Resumen ${XSS}`,
      promesas: [
        {
          id: "F1.a",
          estado: "tras_intervencion",
          intervencion: { tipo: "configuracion_entrega", descripcion: "Rellenar el teléfono" },
          evidencias: [captura],
        },
        { id: "F1.b", estado: "verificada", evidencias: [captura] },
        { id: "F1.c", estado: "no_ensayada", motivo: "sin canal" },
        {
          id: "F1.d",
          estado: "tras_intervencion",
          intervencion: { tipo: "rescate", descripcion: "Soporte", bloqueo_original: "producto" },
          evidencias: [captura],
        },
        {
          id: "F1.e",
          estado: "fallida",
          bloqueo: "producto",
          evidencias: [
            { tipo: "codigo", ref: "web/src/crm/Guest.tsx:9" },
            { tipo: "snapshot", tag: "S_1", campo: "cuentas" },
            { tipo: "diff", de: "S_0", a: "S_1", cambio: "mesas" },
          ],
        },
      ],
      arreglar: { producto: [`Arreglar ${XSS}`], entrega: ["Teléfono"] },
    },
  ],
  hallazgos: [
    {
      id: "H1",
      titulo: `Hallazgo ${XSS}`,
      ficha: "F1",
      promesa: "F1.a",
      area: "entrega",
      gravedad: "bloqueante",
      tras_intervencion: true,
      evidencias: [
        captura,
        { tipo: "codigo", ref: "src/a.ts:1" },
        { tipo: "snapshot", tag: "S_1" },
        { tipo: "snapshot", tag: "S_1", campo: "cuentas" },
        { tipo: "diff", de: "S_0", a: "S_1" },
        { tipo: "diff", de: "S_0", a: "S_1", cambio: "mesas" },
      ],
    },
    {
      id: "H2",
      titulo: "Otro",
      ficha: "F1",
      area: "oferta",
      gravedad: "friccion",
      evidencias: [captura],
    },
  ],
  descartados: [
    { titulo: "Cookie", tipo: "artefacto_entorno", motivo: "localhost" },
    { titulo: "Solape", tipo: "falso_positivo", motivo: "pegadas", ficha: "F1" },
  ],
  no_ensayado: [
    { texto: "Offline", motivo: "sin red", ficha: "F1" },
    { texto: "No-show", motivo: "fuera de hora" },
  ],
};

function model(acta: unknown = actaValue, history = false): ActaModel {
  const result = checkActa({
    ensayo,
    fichas: [{ archivo: "fichas/f1.yaml", ficha }],
    seal: history ? { ...seal, history: [{ sealed_at: seal.sealed_at, files }] } : seal,
    manifest: files,
    acta,
    probe: {
      image: () => true,
      codeLines: () => 10,
      snapshots: [
        {
          tag: "S_0",
          taken_at: seal.sealed_at,
          after_intervention: false,
          reader_sha256: {},
          data: { cuentas: [], mesas: 0 },
        },
        {
          tag: "S_1",
          taken_at: "2026-12-18T09:00:00.000Z",
          after_intervention: false,
          reader_sha256: {},
          data: { cuentas: [], mesas: 1 },
        },
      ],
      diffFile: () => true,
    },
  });
  if (!result.ok) throw new Error(JSON.stringify(result.problemas));
  return {
    ensayo,
    seal: result.seal,
    acta: result.acta,
    fichas: result.fichas,
    avisos: result.avisos,
    base: "../ensayo",
    version: "2.0.0",
  };
}

describe("renderActa", () => {
  const page = renderActa(model(actaValue, true));

  it("escapes every value from the record", () => {
    expect(page).not.toContain("<img");
    expect(page).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(page).toContain("Comanda &lt;b&gt;");
  });

  it("is self-contained: strict CSP, no script, no remote resource", () => {
    expect(page).toContain('content="default-src &#39;none&#39;; img-src &#39;self&#39;');
    expect(page).not.toMatch(/<script|https?:\/\/|<link|@import/);
  });

  it("links evidence relative to the acta and labels interventions", () => {
    expect(page).toContain('href="../ensayo/capturas/F1/14%2Bgrupo.png"');
    expect(page).toContain('href="../ensayo/snapshots/S_1.json">estado S_1 · cuentas');
    expect(page).toContain('href="../ensayo/snapshots/diff-S_0-S_1.txt">diff S_0 → S_1 · mesas');
    expect(page).toContain("<code>src/a.ts:1</code>");
    expect(page).toContain("TRAS INTERVENCIÓN");
    expect(page).toContain("Con configuración");
    expect(page).toContain("Rescatada");
    expect(page).toContain("Fallida · producto");
    expect(page).toContain(
      '<span class="ev"><code>Guest.tsx:9</code><a href="../ensayo/snapshots/S_1.json">estado S_1</a><a href="../ensayo/snapshots/diff-S_0-S_1.txt">diff S_0 → S_1</a></span>',
    );
  });

  it("shows the computed verdict, its condition, the side sections and the seal", () => {
    expect(page).toContain('<span class="sello entregar_con_ayuda">Entregar con ayuda</span>');
    expect(page).toContain("Condición de entrega");
    expect(page).toContain("Se puede entregar 1 cliente; 1 necesita ayuda en la entrega");
    expect(page).toContain("No ensayado");
    expect(page).toContain("F1 · sin canal");
    expect(page).toContain("Artefacto del entorno local — localhost");
    expect(page).toContain("Falso positivo · F1 — pegadas");
    expect(page).toContain("2026-12-18 08:41 UTC");
    expect(page).toContain(
      "Avisos de integridad</strong><ul><li>se volvió a sellar antes del primer snapshot</li>",
    );
    expect(page).toContain("Sello SHA-256 de 1 archivo ");
  });

  it("is byte-for-byte deterministic", () => {
    expect(renderActa(model(actaValue, true))).toBe(page);
  });

  it("states empty sections instead of hiding them", () => {
    const bare = {
      version: 1,
      fichas: [
        {
          id: "F1",
          resumen: "Todo bien",
          promesas: ["F1.a", "F1.b", "F1.c", "F1.d", "F1.e"].map((id) => ({
            id,
            estado: "verificada",
            evidencias: [captura],
          })),
          veredicto_redactado: "entregar",
        },
      ],
    };
    const empty = renderActa(model(bare));
    expect(empty).toContain("El ensayo no confirmó ningún hallazgo.");
    expect(empty).toContain("No se descartó nada.");
    expect(empty).toContain("El Regidor no declaró nada sin ensayar.");
    expect(empty).toContain("Nada que arreglar en lo ensayado");
    expect(empty).toContain("Se puede entregar 1 cliente en lo ensayado");
    expect(empty).not.toContain("Avisos de integridad");
  });
});

describe("blocked customer", () => {
  it("lists why it must not be delivered", () => {
    const blocked = structuredClone(actaValue);
    const promesa = blocked.fichas[0]?.promesas[1];
    if (promesa === undefined) throw new Error("fixture");
    Object.assign(promesa, { estado: "fallida", bloqueo: "oferta" });
    const page = renderActa(model(blocked));
    expect(page).toContain(
      '<ul class="motivos"><li>«Alergias» (F1.b) falló: bloqueo de oferta</li></ul>',
    );
    expect(page).toContain("1 de 1 cliente no se puede entregar todavía");
  });
});

describe("headline", () => {
  it("answers with the worst verdict first", () => {
    expect(titular(["no_entregar", "entregar"])).toBe(
      "1 de 2 clientes no se puede entregar todavía",
    );
    expect(titular(["no_entregar", "no_entregar", "entregar"])).toBe(
      "2 de 3 clientes no se pueden entregar todavía",
    );
    expect(titular(["sin_base_para_decidir", "entregar"])).toBe(
      "No hay base para decidir 1 de 2 clientes",
    );
    expect(titular(["entregar_con_ayuda", "entregar_con_ayuda"])).toBe(
      "Se pueden entregar 2 clientes; 2 necesitan ayuda en la entrega",
    );
    expect(titular(["entregar", "entregar"])).toBe("Se pueden entregar 2 clientes en lo ensayado");
  });

  it("picks the worst verdict, defaulting to a delivery for an empty list", () => {
    expect(peor(["entregar", "sin_base_para_decidir", "entregar_con_ayuda"])).toBe(
      "sin_base_para_decidir",
    );
    expect(peor([])).toBe("entregar");
  });
});

describe("html helpers", () => {
  it("escapes text, numbers and keeps nested html", () => {
    expect(escapeHtml(`<a href='x'>&\`</a>`)).toBe(
      "&lt;a href=&#39;x&#39;&gt;&amp;&#96;&lt;/a&gt;",
    );
    expect(html`<p>${"<"}${1}${html`<b>${"&"}</b>`}${[html`<i></i>`]}</p>`.html).toBe(
      "<p>&lt;1<b>&amp;</b><i></i></p>",
    );
  });

  it("builds encoded relative links that can never form a scheme", () => {
    expect(hrefTo("", "capturas/a b.png")).toBe("capturas/a%20b.png");
    expect(hrefTo("../x/./", "a.png")).toBe("../x/a.png");
    expect(hrefTo("", "javascript:alert(1)")).toBe("javascript%3Aalert(1)");
  });
});
