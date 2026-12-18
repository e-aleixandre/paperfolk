import { ACTA_CSS } from "./acta-css.js";
import {
  type CapacidadCubierta,
  type Cobertura,
  type EstadoCapacidad,
  huecos,
  porcentaje,
} from "./coverage.js";
import { EMPTY, type Html, hrefTo, html, trusted } from "./html.js";

// mapa.html: the coverage of a product across several rehearsals, on one
// self-contained page with the acta's look. No script, nothing fetched; the
// only figures are the ones `paperfolk coverage` computed.

export type MapaModel = {
  readonly cobertura: Extract<Cobertura, { ok: true }>;
  readonly version: string;
};

const CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

export const ESTADO_LABEL: Readonly<Record<EstadoCapacidad, string>> = {
  verificada: "Verificada",
  tras_intervencion: "Tras intervención",
  parcial: "Parcial",
  fallida: "Fallida",
  sin_ensayar: "Sin ensayar",
  no_ensayable: "No ensayable",
};

const PROMESA_LABEL = {
  verificada: "verificada",
  fallida: "fallida",
  tras_intervencion: "tras intervención",
  no_ensayada: "no ensayada",
} as const;

const MAPA_CSS = `
.barra{display:flex;height:14px;margin:18px 0 0;border:1px solid var(--tinta);background:var(--hoja)}
.barra span{display:block;min-width:0}
.e-verificada{background:var(--ok)}.e-tras_intervencion{background:var(--plano)}.e-parcial{background:#8aa1ad}
.e-fallida{background:var(--oxido)}.e-sin_ensayar{background:repeating-linear-gradient(45deg,var(--fina) 0 4px,transparent 4px 8px)}
.e-no_ensayable{background:var(--suave)}
.cifras.seis{grid-template-columns:repeat(6,1fr)}
.cifras dt i{display:inline-block;width:9px;height:9px;margin-right:6px;border:1px solid var(--tinta);vertical-align:0}
.st{font:600 11px/1.6 var(--mono);text-transform:uppercase;letter-spacing:.04em;white-space:nowrap}
.st.verificada{color:var(--ok)}.st.fallida{color:var(--oxido)}.st.tras_intervencion,.st.parcial{color:var(--plano)}
.st.sin_ensayar,.st.no_ensayable{color:var(--suave)}
.dominio{margin-bottom:18px}
.dominio h3{font:700 18px/1.25 var(--serif);margin:0 0 8px}
col.k1{width:38%}col.k2{width:16%}col.k3{width:46%}
td p.nada{margin:0 0 4px}
.intentos li{font-size:13px;margin-top:2px}.intentos li:first-child{margin-top:0}
.intentos small{font:11.5px var(--mono);color:var(--suave)}
.huecos li{display:grid;grid-template-columns:110px 1fr;gap:10px}
@media (max-width:760px){
  .cifras.seis{grid-template-columns:1fr 1fr}
  .cifras.seis div{border-bottom:1px solid var(--tinta)}
  .cifras.seis div:nth-last-child(-n+2){border-bottom:0}
  .huecos li{grid-template-columns:1fr;gap:0}
}
`;

const pct = (n: number, cobertura: MapaModel["cobertura"], malo = false) =>
  `${porcentaje(n, cobertura.resumen, malo)} %`;

function cabecera(model: MapaModel): Html {
  const { mapa, ensayos, resumen } = model.cobertura;
  const revision = mapa.revision ?? [...new Set(ensayos.map((e) => e.revision))].join(" · ");
  return html`<header class="cajetin"><div class="c-marca"><strong>Paperfolk</strong><span>Mapa de cobertura</span></div>
<dl><div><dt>Producto</dt><dd>${mapa.producto}</dd></div><div><dt>Revisión</dt><dd>${revision}</dd></div><div><dt>Ensayos</dt><dd>${ensayos.length}</dd></div><div><dt>Capacidades</dt><dd>${resumen.total}</dd></div></dl></header>`;
}

function titular(model: MapaModel): string {
  const { resumen } = model.cobertura;
  const c = model.cobertura;
  if (resumen.aplicables === 0)
    return "Ninguna capacidad del mapa se puede ensayar en este entorno";
  return `Cubierto el ${pct(resumen.cubiertas, c)} del producto; verificado el ${pct(resumen.porEstado.verificada, c)}`;
}

function resumen(model: MapaModel): Html {
  const c = model.cobertura;
  const { porEstado, aplicables, cubiertas } = c.resumen;
  const order: ReadonlyArray<EstadoCapacidad> = [
    "verificada",
    "tras_intervencion",
    "parcial",
    "fallida",
    "sin_ensayar",
    "no_ensayable",
  ];
  const segments = order
    .filter((e) => e !== "no_ensayable" && porEstado[e] > 0)
    .map((e) => html`<span class="e-${e}" style="flex-grow:${porEstado[e]}"></span>`);
  const cifras = order.map(
    (e) =>
      html`<div><dt><i class="e-${e}"></i>${ESTADO_LABEL[e]}</dt><dd>${porEstado[e]}</dd></div>`,
  );
  const n = porEstado.fallida;
  const fallidas = `${n} ${n === 1 ? "fallida" : "fallidas"} (${pct(n, c, true)})`;
  return html`<section class="veredicto"><p class="etq"><span>Cobertura · ${cubiertas} de ${aplicables} capacidades ensayables intentadas · ${fallidas}</span></p>
<h1>${titular(model)}</h1>
<p class="lead">Cubierta es intentada al menos una vez, con evidencia que pasa <code>paperfolk check</code>. Un fallo cuenta como cubierto, nunca como aprobado. Las no ensayables no entran en los porcentajes.</p>
<div class="barra" role="img" aria-label="${cubiertas} de ${aplicables} capacidades cubiertas">${segments}</div>
<dl class="cifras seis">${cifras}</dl>${pendientes(model)}${avisos(model)}</section>`;
}

function pendientes(model: MapaModel): Html {
  const open = huecos(model.cobertura.capacidades);
  if (open.length === 0) {
    return html`<section class="primero"><h2>Huecos pendientes</h2><p class="nada">No queda ninguna capacidad ensayable sin intentar ni fallida.</p></section>`;
  }
  const rows = open.map(
    (c) =>
      html`<li><span class="st ${c.estado}">${ESTADO_LABEL[c.estado]}</span><span><strong>${c.capacidad.titulo}</strong><small>${c.capacidad.id} · ${c.capacidad.dominio}${c.capacidad.critica ? " · crítica" : ""}</small></span></li>`,
  );
  return html`<section class="primero huecos"><h2>Huecos pendientes · ${open.length}</h2><ol>${rows}</ol></section>`;
}

function avisos(model: MapaModel): Html {
  const list = model.cobertura.avisos;
  if (list.length === 0) return EMPTY;
  return html`<div class="avisos"><strong>Avisos</strong><ul>${list.map((a) => html`<li>${a}</li>`)}</ul></div>`;
}

function intentos(c: CapacidadCubierta, model: MapaModel): Html {
  const motivo = c.estado === "no_ensayable" ? c.capacidad.motivo_no_ensayable : undefined;
  const why =
    motivo !== undefined
      ? html`<p class="nada">${motivo}</p>`
      : c.intentos.length === 0
        ? html`<p class="nada">Ningún ensayo la ha tocado todavía.</p>`
        : EMPTY;
  if (c.intentos.length === 0) return why;
  const actas = new Map(model.cobertura.ensayos.map((e) => [e.nombre, e.acta]));
  const rows = c.intentos.map((i) => {
    const acta = actas.get(i.ensayo) ?? null;
    const where =
      acta === null ? html`${i.ensayo}` : html`<a href="${hrefTo("", acta)}">${i.ensayo}</a>`;
    return html`<li>${i.promesa} · ${i.rescate ? "rescatada (cuenta como fallida)" : PROMESA_LABEL[i.estado]} <small>(${where} · ${i.ficha})</small></li>`;
  });
  return html`${why}<ul class="intentos">${rows}</ul>`;
}

function dominios(model: MapaModel): Html {
  const names = [...new Set(model.cobertura.capacidades.map((c) => c.capacidad.dominio))];
  return html`${names.map((dominio) => {
    const rows = model.cobertura.capacidades
      .filter((c) => c.capacidad.dominio === dominio)
      .map((c) => {
        const crit = c.capacidad.critica ? html` <span class="crit">· crítica</span>` : EMPTY;
        const conflicto = c.conflicto ? html`<span class="marca">CONFLICTO</span>` : EMPTY;
        return html`<tr><th scope="row">${c.capacidad.titulo}${crit}<small>${c.capacidad.id}</small></th><td data-l="Estado"><span class="st ${c.estado}">${ESTADO_LABEL[c.estado]}</span>${conflicto}</td><td data-l="Promesas que la ensayan">${intentos(c, model)}</td></tr>`;
      });
    return html`<section class="dominio"><h3>${dominio}</h3><div class="tabla"><table><colgroup><col class="k1"><col class="k2"><col class="k3"></colgroup>
<thead><tr><th scope="col">Capacidad</th><th scope="col">Estado</th><th scope="col">Promesas que la ensayan</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  })}`;
}

export function renderMapa(model: MapaModel): string {
  const nombre = model.cobertura.mapa.producto;
  const page = html`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="no-referrer"><title>Mapa de cobertura · ${nombre}</title><style>${trusted(ACTA_CSS + MAPA_CSS)}</style></head>
<body><div class="hoja">${cabecera(model)}<main>${resumen(model)}<h2 class="sec" id="capacidades">Por dominio</h2>${dominios(model)}</main><footer class="pie"><p>Generado por Paperfolk ${model.version} con paperfolk coverage a partir de mapa.yaml y de ${model.cobertura.ensayos.length} ${model.cobertura.ensayos.length === 1 ? "acta íntegra" : "actas íntegras"}.</p><p>Cubrir una capacidad es haberla intentado con un cliente y una evidencia; no certifica todas sus combinaciones de rol, dispositivo y datos.</p></footer></div></body></html>
`;
  return page.html;
}
