import { ACTA_CSS } from "./acta-css.js";
import type { FichaEvaluada } from "./check.js";
import { gemelaNoEnsayada } from "./coherence.js";
import { EMPTY, type Html, hrefTo, html, trusted } from "./html.js";
import { type Prioridad, prioridades } from "./prioridades.js";
import type { Acta, Area, Ensayo, Evidencia, PromesaActa, Seal, Veredicto } from "./schemas.js";
import { VEREDICTOS } from "./schemas.js";

// acta.html: one self-contained page per rehearsal. Same record, same bytes:
// the only date printed is the seal's, and nothing is fetched (strict CSP,
// no script, no remote fonts or images).

export type ActaModel = {
  readonly ensayo: Ensayo;
  readonly seal: Seal;
  readonly acta: Acta;
  readonly fichas: ReadonlyArray<FichaEvaluada>;
  readonly avisos: ReadonlyArray<string>;
  /** Relative path from the acta's folder to the rehearsal folder ("" when the same). */
  readonly base: string;
  readonly version: string;
};

const CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

export const VEREDICTO_LABEL: Readonly<Record<Veredicto, string>> = {
  entregar: "Entregar",
  entregar_con_ayuda: "Entregar con ayuda",
  no_entregar: "No entregar",
  sin_base_para_decidir: "Sin base para decidir",
};

function estadoLabel(acta: PromesaActa): string {
  switch (acta.estado) {
    case "verificada":
      return "Verificada";
    case "fallida":
      return `Fallida · ${acta.bloqueo}`;
    case "tras_intervencion":
      return acta.intervencion.tipo === "rescate" ? "Rescatada" : "Con configuración";
    case "no_ensayada":
      return "No ensayada";
  }
}

const AREA_LABEL: Readonly<Record<Area, string>> = {
  producto: "Producto",
  oferta: "Oferta",
  entrega: "Entrega",
};

const DESCARTE_LABEL = {
  artefacto_entorno: "Artefacto del entorno local",
  falso_positivo: "Falso positivo",
  no_confirmado: "No confirmado",
} as const;

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** The headline answers the question of the rehearsal with the worst verdict first. */
export function titular(veredictos: ReadonlyArray<Veredicto>): string {
  const total = veredictos.length;
  const n = (v: Veredicto) => veredictos.filter((x) => x === v).length;
  const clientes = `${total} ${plural(total, "cliente", "clientes")}`;
  const se = plural(total, "Se puede", "Se pueden");
  if (n("no_entregar") > 0) {
    const k = n("no_entregar");
    return `${k} de ${clientes} no ${plural(k, "se puede", "se pueden")} entregar todavía`;
  }
  if (n("sin_base_para_decidir") > 0) {
    return `No hay base para decidir ${n("sin_base_para_decidir")} de ${clientes}`;
  }
  if (n("entregar_con_ayuda") > 0) {
    const k = n("entregar_con_ayuda");
    return `${se} entregar ${clientes}; ${k} ${plural(k, "necesita", "necesitan")} ayuda en la entrega`;
  }
  return `${se} entregar ${clientes} en lo ensayado`;
}

export function peor(veredictos: ReadonlyArray<Veredicto>): Veredicto {
  const order: ReadonlyArray<Veredicto> = [
    "no_entregar",
    "sin_base_para_decidir",
    "entregar_con_ayuda",
    "entregar",
  ];
  return order.find((v) => veredictos.includes(v)) ?? "entregar";
}

const basename = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

// Full labels in the findings list; short ones under each promise.
function evidencia(e: Evidencia, base: string, short = false): Html {
  switch (e.tipo) {
    case "captura":
      return html`<a href="${hrefTo(base, e.ruta)}">${short ? basename(e.ruta) : `captura ${e.ruta}`}</a>`;
    case "snapshot": {
      const label = e.campo === undefined || short ? e.tag : `${e.tag} · ${e.campo}`;
      return html`<a href="${hrefTo(base, `snapshots/${e.tag}.json`)}">estado ${label}</a>`;
    }
    case "diff": {
      const label = `${e.de} → ${e.a}${e.cambio === undefined || short ? "" : ` · ${e.cambio}`}`;
      return html`<a href="${hrefTo(base, `snapshots/diff-${e.de}-${e.a}.txt`)}">diff ${label}</a>`;
    }
    case "codigo":
      return html`<code>${short ? basename(e.ref) : e.ref}</code>`;
  }
}

const items = (list: ReadonlyArray<string>): Html[] => list.map((text) => html`<li>${text}</li>`);

// The reasons, worst level first: the first group is the one that decides.
function celdaVeredicto(f: FichaEvaluada): Html {
  const { veredicto, bloqueos, sinBase, condiciones } = f.calculo;
  const grupo = (list: ReadonlyArray<string>, label: string): Html =>
    list.length === 0
      ? EMPTY
      : html`<p class="nivel">${label}</p><ul class="motivos">${items(list)}</ul>`;
  const cond =
    condiciones.length === 0
      ? EMPTY
      : html`<div class="cond"><strong>Condición de entrega</strong><ul>${items(condiciones)}</ul></div>`;
  const sinBaseLabel = bloqueos.length === 0 ? "Decide" : "Además, sin base para decidir";
  return html`<td data-l="Veredicto"><span class="sello ${veredicto}">${VEREDICTO_LABEL[veredicto]}</span>${grupo(bloqueos, "Decide")}${grupo(sinBase, sinBaseLabel)}${cond}</td>`;
}

function celdaPromesas(f: FichaEvaluada, base: string): Html {
  const rows = f.resultados.map(({ promesa, acta }) => {
    const ev =
      acta.estado === "no_ensayada"
        ? EMPTY
        : html`<span class="ev">${acta.evidencias.map((e) => evidencia(e, base, true))}</span>`;
    const crit = promesa.critica ? html` <span class="crit">· crítica</span>` : EMPTY;
    const marca =
      acta.estado === "tras_intervencion"
        ? html`<span class="marca">TRAS INTERVENCIÓN</span>`
        : EMPTY;
    return html`<li><span class="est ${acta.estado}">${estadoLabel(acta)}</span><span>${promesa.texto}${crit}${marca}${ev}</span></li>`;
  });
  return html`<td data-l="Promesas"><ul class="promesas">${rows}</ul></td>`;
}

function celdaArreglar(f: FichaEvaluada): Html {
  const areas = (["producto", "oferta", "entrega"] as const).filter(
    (area) => f.acta.arreglar[area].length > 0,
  );
  if (areas.length === 0) {
    return html`<td data-l="Qué arreglar"><span class="nada">Nada que arreglar en lo ensayado</span></td>`;
  }
  const blocks = areas.map(
    (area) => html`<dt>${AREA_LABEL[area]}</dt><dd><ul>${items(f.acta.arreglar[area])}</ul></dd>`,
  );
  return html`<td data-l="Qué arreglar"><dl class="arreglar">${blocks}</dl></td>`;
}

function filaFicha(f: FichaEvaluada, base: string): Html {
  const { ficha } = f;
  return html`<tr><th scope="row">${ficha.cliente}<small>${ficha.id} · ${ficha.perfil}</small><p>${f.acta.resumen}</p></th>${celdaVeredicto(f)}${celdaPromesas(f, base)}${celdaArreglar(f)}</tr>`;
}

function tablaFichas(model: ActaModel): Html {
  return html`<h2 class="sec" id="clientes">Un cliente por fila</h2>
<div class="tabla"><table><colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"></colgroup>
<thead><tr><th scope="col">Cliente</th><th scope="col">Veredicto calculado</th><th scope="col">Promesas vendidas</th><th scope="col">Qué arreglar</th></tr></thead>
<tbody>${model.fichas.map((f) => filaFicha(f, model.base))}</tbody></table></div>`;
}

function hallazgo(h: Acta["hallazgos"][number], n: number, base: string): Html {
  const marca = h.tras_intervencion ? html`<span class="marca">TRAS INTERVENCIÓN</span>` : EMPTY;
  const ev = h.evidencias.map((e) => evidencia(e, base));
  return html`<li><span class="num">${n}</span><div><strong>${h.titulo}</strong><span class="sub">${h.ficha} · ${AREA_LABEL[h.area]}${h.promesa === undefined ? "" : ` · ${h.promesa}`}</span>${marca}<div class="ev">${ev}</div></div></li>`;
}

// Blocking findings stay in view; frictions fold away under a native
// <details>, so the page stays short without any script.
function hallazgos(model: ActaModel): Html {
  const list = model.acta.hallazgos;
  if (list.length === 0) {
    return html`<h2 class="sec" id="hallazgos">Hallazgos confirmados</h2><p class="vacio">El ensayo no confirmó ningún hallazgo.</p>`;
  }
  const bloqueantes = list.filter((h) => h.gravedad === "bloqueante");
  const fricciones = list.filter((h) => h.gravedad === "friccion");
  const shown = bloqueantes.map((h, i) => hallazgo(h, i + 1, model.base));
  const folded = fricciones.map((h, i) => hallazgo(h, bloqueantes.length + i + 1, model.base));
  const top =
    bloqueantes.length === 0
      ? html`<p class="vacio">Ningún hallazgo bloquea una promesa.</p>`
      : html`<ol class="hallazgos">${shown}</ol>`;
  const rest =
    fricciones.length === 0
      ? EMPTY
      : html`<details class="plegado"><summary>${fricciones.length} ${plural(fricciones.length, "fricción", "fricciones")} (cuestan, pero la promesa se cumple)</summary><ol class="hallazgos">${folded}</ol></details>`;
  return html`<h2 class="sec" id="hallazgos">Hallazgos confirmados · ${bloqueantes.length} ${plural(bloqueantes.length, "bloqueante", "bloqueantes")}</h2>${top}${rest}`;
}

function descartados(model: ActaModel): Html {
  const list = model.acta.descartados;
  if (list.length === 0) {
    return html`<section><h2 class="sec" id="descartados">Descartado</h2><p class="vacio">No se descartó nada.</p></section>`;
  }
  const body = html`<ul class="lista">${list.map((d) => html`<li><strong>${d.titulo}</strong><small>${DESCARTE_LABEL[d.tipo]}${d.ficha === undefined ? "" : ` · ${d.ficha}`} — ${d.motivo}</small></li>`)}</ul>`;
  return html`<section><h2 class="sec" id="descartados">Descartado</h2><details class="plegado"><summary>${list.length} ${plural(list.length, "candidato descartado", "candidatos descartados")} (no suben el veredicto)</summary>${body}</details></section>`;
}

function noEnsayado(model: ActaModel): Html {
  const fromPromesas = model.fichas.flatMap((f) =>
    f.resultados.flatMap(({ promesa, acta }) =>
      acta.estado === "no_ensayada"
        ? [{ texto: promesa.texto, motivo: acta.motivo, ficha: f.ficha.id }]
        : [],
    ),
  );
  const extra = model.acta.no_ensayado.filter(
    (n) => gemelaNoEnsayada(n, model.fichas) === undefined,
  );
  const list = [...fromPromesas, ...extra];
  const body =
    list.length === 0
      ? html`<p class="vacio">El Regidor no declaró nada sin ensayar. Un ensayo nunca lo cubre todo: lo que no esté en las fichas no se ha probado.</p>`
      : html`<ul class="lista no-ensayado">${list.map((n) => html`<li><strong>${n.texto}</strong><small>${n.ficha === undefined ? "" : `${n.ficha} · `}${n.motivo}</small></li>`)}</ul>`;
  return html`<section><h2 class="sec" id="no-ensayado">No ensayado</h2>${body}</section>`;
}

function cabecera(model: ActaModel): Html {
  const { producto } = model.ensayo;
  const sellado = `${model.seal.sealed_at.slice(0, 16).replace("T", " ")} UTC`;
  return html`<header class="cajetin"><div class="c-marca"><strong>Paperfolk</strong><span>Acta de lanzamiento</span></div>
<dl><div><dt>Producto</dt><dd>${producto.nombre}</dd></div><div><dt>Revisión</dt><dd>${producto.revision}</dd></div><div><dt>Sellado</dt><dd>${sellado}</dd></div><div><dt>Clientes</dt><dd>${model.fichas.length}</dd></div></dl></header>`;
}

const NIVEL_LABEL: Readonly<Record<Prioridad["nivel"], string>> = {
  no_entregar: "Bloquea",
  sin_base_para_decidir: "Sin base",
  entregar_con_ayuda: "Al entregar",
};

const MAX_PRIORIDADES = 5;

function primero(model: ActaModel): Html {
  const all = prioridades(model.fichas, model.acta.hallazgos);
  if (all.length === 0) {
    return html`<section class="primero" aria-labelledby="primero"><h2 id="primero">Qué arreglar primero</h2><p class="nada">Nada bloquea la entrega en lo ensayado.</p></section>`;
  }
  const rows = all.slice(0, MAX_PRIORIDADES).map((p) => {
    const where = [p.fichas.join(", "), p.area === null ? "" : AREA_LABEL[p.area], p.promesa ?? ""]
      .filter((part) => part !== "")
      .join(" · ");
    return html`<li><span class="niv ${p.nivel}">${NIVEL_LABEL[p.nivel]}</span><span><strong>${p.titulo}</strong><small>${where}</small></span></li>`;
  });
  const more = all.length - MAX_PRIORIDADES;
  const tail =
    more > 0
      ? html`<p class="mas">Y ${more} más en <a href="#clientes">la tabla por cliente</a>.</p>`
      : EMPTY;
  return html`<section class="primero" aria-labelledby="primero"><h2 id="primero">Qué arreglar primero</h2><ol>${rows}</ol>${tail}</section>`;
}

function resumen(model: ActaModel): Html {
  const veredictos = model.fichas.map((f) => f.calculo.veredicto);
  const worst = peor(veredictos);
  const cifras = VEREDICTOS.map(
    (v) =>
      html`<div class="${v}"><dt>${VEREDICTO_LABEL[v]}</dt><dd>${veredictos.filter((x) => x === v).length}</dd></div>`,
  );
  return html`<section class="veredicto"><p class="etq"><span class="sello grande ${worst}">${VEREDICTO_LABEL[worst]}</span><span>Ensayo general · veredicto calculado, no redactado</span></p>
<h1>${titular(veredictos)}</h1>
<p class="lead">Cada veredicto sale de las promesas vendidas y de su evidencia, con las reglas de <code>paperfolk check</code>. Lo no ensayado no cuenta como bueno.</p>
<dl class="cifras">${cifras}</dl>${primero(model)}${avisos(model)}</section>`;
}

function avisos(model: ActaModel): Html {
  if (model.avisos.length === 0) return EMPTY;
  return html`<div class="avisos"><strong>Avisos de integridad</strong><ul>${items(model.avisos)}</ul></div>`;
}

function pie(model: ActaModel): Html {
  const files = Object.keys(model.seal.files).length;
  return html`<footer class="pie"><p>Generado por Paperfolk ${model.version} a partir de acta.json. Sello SHA-256 de ${files} ${plural(files, "archivo", "archivos")} (fichas, ensayo y apuestas), íntegro al generar.</p><p>Un ensayo muestra lo que pasó con estos clientes en este entorno; no predice la conducta de personas reales.</p></footer>`;
}

export function renderActa(model: ActaModel): string {
  const page = html`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="no-referrer"><title>Acta de lanzamiento · ${model.ensayo.producto.nombre}</title><style>${trusted(ACTA_CSS)}</style></head>
<body><div class="hoja">${cabecera(model)}<main>${resumen(model)}${tablaFichas(model)}${hallazgos(model)}<div class="dos">${noEnsayado(model)}${descartados(model)}</div></main>${pie(model)}</div></body></html>
`;
  return page.html;
}
