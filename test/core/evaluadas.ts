import type { FichaEvaluada } from "../../src/core/check.js";
import type { PromesaActa, PromesaFicha } from "../../src/core/schemas.js";
import { calcularVeredicto, type Resultado } from "../../src/core/verdict.js";
import { ficha } from "./base.js";

// Evaluated fichas built directly, for the parts of the core that only read
// the judge's output (priorities, coverage).

const captura = { tipo: "captura", ruta: "capturas/ok.png" } as const;

// Omit over each member of the union, so every state keeps its own fields.
type SinId = PromesaActa extends infer P ? (P extends unknown ? Omit<P, "id"> : never) : never;

export const ok: SinId = {
  estado: "verificada",
  evidencias: [captura],
};
export const falla = (bloqueo: "producto" | "oferta" | "entrega"): SinId => ({
  estado: "fallida",
  bloqueo,
  evidencias: [captura],
});
export const sinEnsayar: SinId = { estado: "no_ensayada", motivo: "sin canal" };
export const rescate: SinId = {
  estado: "tras_intervencion",
  intervencion: { tipo: "rescate", descripcion: "soporte", bloqueo_original: "oferta" },
  evidencias: [captura],
};
export const configurada: SinId = {
  estado: "tras_intervencion",
  intervencion: { tipo: "configuracion_entrega", descripcion: "Rellenar el teléfono" },
  evidencias: [captura],
};

export type Linea = {
  readonly id: string;
  readonly critica?: boolean;
  readonly capacidad?: string;
  readonly acta: SinId;
};

export function evaluada(
  id: string,
  lineas: ReadonlyArray<Linea>,
  condiciones: ReadonlyArray<string> = [],
): FichaEvaluada {
  const resultados: Resultado[] = lineas.map((l) => {
    const promesa: PromesaFicha = {
      id: l.id,
      texto: `Promesa ${l.id}`,
      critica: l.critica ?? true,
      ...(l.capacidad === undefined ? {} : { capacidad: l.capacidad }),
    };
    return { promesa, acta: { ...l.acta, id: l.id } as PromesaActa };
  });
  return {
    ficha: { ...ficha, id, promesas: resultados.map((r) => r.promesa) },
    acta: {
      id,
      resumen: "r",
      promesas: resultados.map((r) => r.acta),
      condiciones_entrega: [...condiciones],
      arreglar: { producto: [], oferta: [], entrega: [] },
    },
    resultados,
    calculo: calcularVeredicto(resultados, condiciones),
  };
}
