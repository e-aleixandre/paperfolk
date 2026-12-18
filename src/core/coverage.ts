import type { FichaEvaluada } from "./check.js";
import type { Problem } from "./issues.js";
import type { Capacidad, Mapa, PromesaActa } from "./schemas.js";

// paperfolk coverage: how much of the product several rehearsals tried and
// how much of it held, against mapa.yaml. Coverage and success are separate
// numbers on purpose: a capability that was tried and failed is covered (we
// know about it), never approved. Contradicting results stay visible as a
// conflict and the failure wins; the last green never overwrites it.

export type EstadoCapacidad =
  "verificada" | "fallida" | "tras_intervencion" | "parcial" | "sin_ensayar" | "no_ensayable";

export type Ensayado = {
  /** How the rehearsal is named in the report (its folder, relative). */
  readonly nombre: string;
  readonly revision: string;
  readonly fichas: ReadonlyArray<FichaEvaluada>;
  /** Path from mapa.html's folder to the rehearsal's acta.html, when it is current. */
  readonly acta: string | null;
  /** The integrity notices check gave this rehearsal. */
  readonly avisos: ReadonlyArray<string>;
};

export type Intento = {
  readonly ensayo: string;
  readonly ficha: string;
  readonly promesa: string;
  readonly estado: PromesaActa["estado"];
  /** It only worked because support did it: a failure for coverage, as for the verdict. */
  readonly rescate: boolean;
};

export type CapacidadCubierta = {
  readonly capacidad: Capacidad;
  readonly estado: EstadoCapacidad;
  readonly intentos: ReadonlyArray<Intento>;
  readonly conflicto: boolean;
};

export type ResumenCobertura = {
  readonly total: number;
  /** Capabilities that can be rehearsed: the denominator of every percentage. */
  readonly aplicables: number;
  readonly cubiertas: number;
  readonly porEstado: Readonly<Record<EstadoCapacidad, number>>;
};

export type Cobertura =
  | { readonly ok: false; readonly problemas: ReadonlyArray<Problem> }
  | {
      readonly ok: true;
      readonly mapa: Mapa;
      readonly ensayos: ReadonlyArray<Ensayado>;
      readonly capacidades: ReadonlyArray<CapacidadCubierta>;
      readonly resumen: ResumenCobertura;
      readonly avisos: ReadonlyArray<string>;
    };

export const ESTADOS: ReadonlyArray<EstadoCapacidad> = [
  "verificada",
  "tras_intervencion",
  "parcial",
  "fallida",
  "sin_ensayar",
  "no_ensayable",
];

const CUBIERTA: ReadonlySet<EstadoCapacidad> = new Set([
  "verificada",
  "tras_intervencion",
  "parcial",
  "fallida",
]);

const falla = (i: Intento): boolean => i.estado === "fallida" || i.rescate;

function estadoDe(capacidad: Capacidad, intentos: ReadonlyArray<Intento>): EstadoCapacidad {
  const probados = intentos.filter((i) => i.estado !== "no_ensayada");
  if (probados.length === 0) return capacidad.ensayable ? "sin_ensayar" : "no_ensayable";
  if (probados.some(falla)) return "fallida";
  if (probados.some((i) => i.estado === "tras_intervencion")) return "tras_intervencion";
  return probados.length < intentos.length ? "parcial" : "verificada";
}

function intentosDe(ensayos: ReadonlyArray<Ensayado>, mapa: Mapa, problemas: Problem[]) {
  const known = new Set(mapa.capacidades.map((c) => c.id));
  const out = new Map<string, Intento[]>();
  let sinCapacidad = 0;
  for (const ensayo of ensayos) {
    for (const f of ensayo.fichas) {
      for (const { promesa, acta } of f.resultados) {
        const id = promesa.capacidad;
        if (id === undefined) {
          sinCapacidad += 1;
        } else if (!known.has(id)) {
          problemas.push({
            donde: `${ensayo.nombre} → ${f.ficha.id} → ${promesa.id}`,
            mensaje: `cita la capacidad «${id}», que no existe en mapa.yaml`,
          });
        } else {
          const rescate =
            acta.estado === "tras_intervencion" && acta.intervencion.tipo === "rescate";
          const intento = { ensayo: ensayo.nombre, ficha: f.ficha.id, promesa: promesa.id };
          out.set(id, [...(out.get(id) ?? []), { ...intento, estado: acta.estado, rescate }]);
        }
      }
    }
  }
  return { porCapacidad: out, sinCapacidad };
}

function avisosDe(
  mapa: Mapa,
  ensayos: ReadonlyArray<Ensayado>,
  capacidades: ReadonlyArray<CapacidadCubierta>,
  sinCapacidad: number,
): string[] {
  const out: string[] = ensayos.flatMap((e) => e.avisos.map((a) => `${e.nombre}: ${a}`));
  const revisiones = [...new Set(ensayos.map((e) => e.revision))];
  if (revisiones.length > 1) {
    out.push(`los ensayos no son de la misma revisión (${revisiones.join(", ")})`);
  }
  const declared = mapa.revision;
  if (declared !== undefined && revisiones.some((r) => r !== declared)) {
    out.push(`mapa.yaml es de ${declared} y hay ensayos de otra revisión`);
  }
  for (const c of capacidades) {
    if (!c.capacidad.ensayable && c.estado !== "no_ensayable") {
      out.push(`${c.capacidad.id} figura como no ensayable y sí se ensayó: revisa mapa.yaml`);
    }
    if (c.conflicto) {
      out.push(
        `${c.capacidad.id}: unos ensayos la verifican y otros la ven fallar; cuenta fallida`,
      );
    }
  }
  if (sinCapacidad > 0) {
    const s = sinCapacidad === 1;
    out.push(
      `${sinCapacidad} ${s ? "promesa no enlaza" : "promesas no enlazan"} con el mapa (sin capacidad:): no ${s ? "cuenta" : "cuentan"} en la cobertura`,
    );
  }
  return out;
}

export function cobertura(mapa: Mapa, ensayos: ReadonlyArray<Ensayado>): Cobertura {
  const problemas: Problem[] = [];
  const { porCapacidad, sinCapacidad } = intentosDe(ensayos, mapa, problemas);
  if (problemas.length > 0) return { ok: false, problemas };
  const capacidades = mapa.capacidades.map((capacidad) => {
    const intentos = porCapacidad.get(capacidad.id) ?? [];
    const conflicto = intentos.some(falla) && intentos.some((i) => i.estado === "verificada");
    return { capacidad, estado: estadoDe(capacidad, intentos), intentos, conflicto };
  });
  const count = (estado: EstadoCapacidad) => capacidades.filter((c) => c.estado === estado).length;
  const porEstado = Object.fromEntries(ESTADOS.map((e) => [e, count(e)])) as Record<
    EstadoCapacidad,
    number
  >;
  const resumen: ResumenCobertura = {
    total: capacidades.length,
    aplicables: capacidades.length - porEstado.no_ensayable,
    cubiertas: capacidades.filter((c) => CUBIERTA.has(c.estado)).length,
    porEstado,
  };
  const avisos = avisosDe(mapa, ensayos, capacidades, sinCapacidad);
  return { ok: true, mapa, ensayos, capacidades, resumen, avisos };
}

/**
 * Share of the rehearsable capabilities, rounded down so 99.6 % covered never
 * reads as 100 %. Bad news is never hidden: one failure in 101 is 1 %, not 0 %.
 */
export function porcentaje(n: number, resumen: ResumenCobertura, malo = false): number {
  if (resumen.aplicables === 0) return 0;
  const down = Math.floor((100 * n) / resumen.aplicables);
  return malo && n > 0 ? Math.max(down, 1) : down;
}

/** What is still open, critical first: never tried, then failed. */
export function huecos(capacidades: ReadonlyArray<CapacidadCubierta>): CapacidadCubierta[] {
  const open = capacidades.filter((c) => c.estado === "sin_ensayar" || c.estado === "fallida");
  const rank = (c: CapacidadCubierta) =>
    (c.capacidad.critica ? 0 : 2) + (c.estado === "sin_ensayar" ? 0 : 1);
  return [...open].sort((a, b) => rank(a) - rank(b));
}
