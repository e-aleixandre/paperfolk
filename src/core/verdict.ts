import type { PromesaActa, PromesaFicha, Veredicto } from "./schemas.js";

// The verdict is computed, never written: in both real rehearsals the
// written verdicts drifted (too soft in BiteRim, three "do not deliver" in
// TableRim where one only needed a phone number filled in). Order of the
// rules: a proven product/offer block wins, then anything critical that has
// no proof, then delivery conditions, and only then a clean delivery.

export type Resultado = { readonly promesa: PromesaFicha; readonly acta: PromesaActa };

export type VeredictoCalculado = {
  readonly veredicto: Veredicto;
  /** Why it is not a plain delivery: blocks first, then missing proof. */
  readonly motivos: ReadonlyArray<string>;
  /** The reasons for «no_entregar», alone. */
  readonly bloqueos: ReadonlyArray<string>;
  /** The reasons for «sin_base_para_decidir», alone. */
  readonly sinBase: ReadonlyArray<string>;
  /** What must be done at delivery for it to hold. */
  readonly condiciones: ReadonlyArray<string>;
};

type Acumulado = { bloqueos: string[]; sinBase: string[]; condiciones: string[] };

function anotar(resultado: Resultado, into: Acumulado): void {
  const { promesa, acta } = resultado;
  const nombre = `«${promesa.texto}» (${promesa.id})`;
  switch (acta.estado) {
    case "verificada":
      return;
    case "fallida":
      if (!promesa.critica) return;
      if (acta.bloqueo === "entrega") {
        into.sinBase.push(
          `${nombre} falló por la entrega y el remedio no se ha probado en el ensayo`,
        );
      } else {
        into.bloqueos.push(`${nombre} falló: bloqueo de ${acta.bloqueo}`);
      }
      return;
    case "tras_intervencion":
      if (acta.intervencion.tipo === "configuracion_entrega") {
        into.condiciones.push(acta.intervencion.descripcion);
      } else if (promesa.critica) {
        into.bloqueos.push(
          `${nombre} solo funcionó tras un rescate; sigue el bloqueo de ${acta.intervencion.bloqueo_original}`,
        );
      }
      return;
    case "no_ensayada":
      if (promesa.critica) into.sinBase.push(`${nombre} no se ensayó: ${acta.motivo}`);
      return;
  }
}

export function calcularVeredicto(
  resultados: ReadonlyArray<Resultado>,
  condicionesEntrega: ReadonlyArray<string>,
): VeredictoCalculado {
  const acc: Acumulado = { bloqueos: [], sinBase: [], condiciones: [] };
  for (const resultado of resultados) anotar(resultado, acc);
  const condiciones = [...acc.condiciones, ...condicionesEntrega];
  const { bloqueos, sinBase } = acc;
  const base = { motivos: [...bloqueos, ...sinBase], bloqueos, sinBase, condiciones };
  if (bloqueos.length > 0) return { veredicto: "no_entregar", ...base };
  if (sinBase.length > 0) return { veredicto: "sin_base_para_decidir", ...base };
  if (condiciones.length > 0) return { veredicto: "entregar_con_ayuda", ...base };
  return { veredicto: "entregar", ...base };
}

/** Exit code of `check` for an intact record: the worst verdict decides. */
export function exitFor(veredictos: ReadonlyArray<Veredicto>): 0 | 1 | 3 {
  if (veredictos.includes("no_entregar")) return 1;
  if (veredictos.includes("sin_base_para_decidir")) return 3;
  return 0;
}
