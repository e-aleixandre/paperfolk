import type { FichaEvaluada } from "./check.js";
import type { Acta, Area } from "./schemas.js";

// «Qué arreglar primero»: the few things that decide the delivery, worst
// first, so whoever reads only the top of the acta still knows what to do.
// Order: what blocks a customer (no_entregar), what leaves no basis to
// decide, then the conditions of a helped delivery. The same title found in
// several customers is one item naming all of them.

export type Nivel = "no_entregar" | "sin_base_para_decidir" | "entregar_con_ayuda";

export type Prioridad = {
  readonly nivel: Nivel;
  readonly titulo: string;
  readonly fichas: ReadonlyArray<string>;
  readonly area: Area | null;
  readonly promesa: string | null;
};

const NIVELES: ReadonlyArray<Nivel> = [
  "no_entregar",
  "sin_base_para_decidir",
  "entregar_con_ayuda",
];
const AREAS: ReadonlyArray<Area | null> = ["producto", "oferta", "entrega", null];

type Item = Omit<Prioridad, "fichas"> & { readonly ficha: string };

function deFicha(f: FichaEvaluada, hallazgos: Acta["hallazgos"]): Item[] {
  const ficha = f.ficha.id;
  const out: Item[] = [];
  for (const { promesa, acta } of f.resultados) {
    if (!promesa.critica) continue;
    const blocks =
      (acta.estado === "fallida" && acta.bloqueo !== "entrega") ||
      (acta.estado === "tras_intervencion" && acta.intervencion.tipo === "rescate");
    const noBase =
      acta.estado === "no_ensayada" || (acta.estado === "fallida" && acta.bloqueo === "entrega");
    if (!blocks && !noBase) continue;
    const nivel: Nivel = blocks ? "no_entregar" : "sin_base_para_decidir";
    const found = hallazgos.filter(
      (h) => h.ficha === ficha && h.promesa === promesa.id && h.gravedad === "bloqueante",
    );
    const area =
      acta.estado === "fallida"
        ? acta.bloqueo
        : acta.estado === "tras_intervencion" && acta.intervencion.tipo === "rescate"
          ? acta.intervencion.bloqueo_original
          : null;
    const base = { nivel, ficha, promesa: promesa.id };
    if (found.length === 0) {
      const titulo =
        acta.estado === "no_ensayada" ? `Sin ensayar: ${promesa.texto}` : promesa.texto;
      out.push({ ...base, titulo, area });
    }
    for (const h of found) out.push({ ...base, titulo: h.titulo, area: h.area });
  }
  for (const condicion of f.calculo.condiciones) {
    out.push({
      nivel: "entregar_con_ayuda",
      ficha,
      titulo: condicion,
      area: "entrega",
      promesa: null,
    });
  }
  return out;
}

const rank = (item: Item): number =>
  NIVELES.indexOf(item.nivel) * AREAS.length + AREAS.indexOf(item.area);

/** Every item that decides a delivery, merged by title and sorted by severity. */
export function prioridades(
  fichas: ReadonlyArray<FichaEvaluada>,
  hallazgos: Acta["hallazgos"],
): Prioridad[] {
  const items = fichas.flatMap((f) => deFicha(f, hallazgos));
  // Stable sort: within one level and area, the record's own order stays.
  const sorted = [...items].sort((a, b) => rank(a) - rank(b));
  const out: Array<Prioridad & { fichas: string[] }> = [];
  for (const item of sorted) {
    const twin = out.find((p) => p.nivel === item.nivel && p.titulo === item.titulo);
    if (twin === undefined) {
      const { ficha, ...rest } = item;
      out.push({ ...rest, fichas: [ficha] });
    } else if (!twin.fichas.includes(item.ficha)) {
      twin.fichas.push(item.ficha);
    }
  }
  return out;
}
