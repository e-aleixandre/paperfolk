import type { FichaEvaluada, SnapshotInfo } from "./check.js";
import type { Problem } from "./issues.js";
import type { Acta, Bloqueo, PromesaActa, Seal } from "./schemas.js";

// Rules that tie the parts of the record together: the timeline (seal
// before any snapshot, interventions owned up to), and findings that must
// agree with the state of the promise they name. Each one closes a way in
// which an honest-looking acta could still reach a softer verdict.

export type CoherenciaInput = {
  readonly seal: Seal;
  readonly acta: Acta;
  readonly fichas: ReadonlyArray<FichaEvaluada>;
  readonly snapshots: ReadonlyArray<SnapshotInfo>;
};

type Out = { problemas: Problem[]; avisos: string[] };

const firstSeal = (seal: Seal): string => seal.history[0]?.sealed_at ?? seal.sealed_at;

function timeline(input: CoherenciaInput, out: Out): void {
  const sealedAt = Date.parse(firstSeal(input.seal));
  for (const snap of input.snapshots) {
    if (Date.parse(snap.taken_at) < sealedAt) {
      out.problemas.push({
        donde: `snapshots/${snap.tag}.json`,
        mensaje: `se tomó antes del primer sello (${firstSeal(input.seal)}): sin sello previo no hay ceguera que acreditar; repite el ensayo sellando antes`,
      });
    }
  }
  const rescued = input.snapshots.filter((s) => s.after_intervention).map((s) => s.tag);
  const owned =
    input.acta.hallazgos.some((h) => h.tras_intervencion) ||
    input.fichas.some((f) => f.resultados.some((r) => r.acta.estado === "tras_intervencion"));
  if (rescued.length > 0 && !owned) {
    out.problemas.push({
      donde: "acta.json",
      mensaje: `${rescued.join(", ")} se tomó TRAS_INTERVENCION, pero ninguna promesa ni hallazgo está marcado tras_intervencion`,
    });
  }
  const readers = new Set(input.snapshots.map((s) => JSON.stringify(s.reader_sha256)));
  if (readers.size > 1) out.avisos.push("el lector de estado cambió entre snapshots");
  for (const entry of input.seal.history) {
    const when =
      entry.snapshots_previos.length > 0
        ? `con ${entry.snapshots_previos.join(", ")} ya tomados`
        : "antes del primer snapshot";
    const what = entry.cambios.length > 0 ? `: ${entry.cambios.join("; ")}` : "";
    out.avisos.push(`se volvió a sellar ${when}${what}`);
  }
}

// The block a promise's state stands for: what failed, or what a rescue carried.
function bloqueoDe(acta: PromesaActa): Bloqueo | null {
  if (acta.estado === "fallida") return acta.bloqueo;
  if (acta.estado !== "tras_intervencion") return null;
  return acta.intervencion.tipo === "rescate" ? acta.intervencion.bloqueo_original : "entrega";
}

function findings(input: CoherenciaInput, out: Out): void {
  for (const hallazgo of input.acta.hallazgos) {
    const evaluada = input.fichas.find((f) => f.ficha.id === hallazgo.ficha);
    const resultado = evaluada?.resultados.find((r) => r.promesa.id === hallazgo.promesa);
    if (hallazgo.gravedad !== "bloqueante" || resultado === undefined) continue;
    const donde = `acta.json → hallazgos[${hallazgo.id}]`;
    const bloqueo = bloqueoDe(resultado.acta);
    if (bloqueo === null) {
      out.problemas.push({
        donde,
        mensaje: `bloquea ${hallazgo.promesa}, pero esa promesa está «${resultado.acta.estado}»: un bloqueo exige fallida o tras_intervencion`,
      });
    } else if (hallazgo.area !== "entrega" && bloqueo !== hallazgo.area) {
      out.problemas.push({
        donde,
        mensaje: `es un bloqueo de ${hallazgo.area}, pero ${hallazgo.promesa} figura como bloqueo de ${bloqueo}: iguala el área o corrige el estado`,
      });
    }
  }
  for (const f of input.fichas) {
    const entrega = input.acta.hallazgos.filter(
      (h) => h.ficha === f.ficha.id && h.area === "entrega",
    );
    if (entrega.length > 0 && f.calculo.veredicto === "entregar") {
      out.problemas.push({
        donde: `acta.json → fichas[${f.ficha.id}]`,
        mensaje: `tiene hallazgos de entrega (${entrega.map((h) => h.id).join(", ")}): escribe la guía o configuración en condiciones_entrega`,
      });
    }
  }
}

// A snapshot taken after an intervention holds the Regidor's changes, so it
// cannot prove on its own that the customer achieved a verified promise.
function rescuedEvidence(input: CoherenciaInput, out: Out): void {
  const rescued = new Set(input.snapshots.filter((s) => s.after_intervention).map((s) => s.tag));
  for (const f of input.fichas) {
    for (const { acta } of f.resultados) {
      if (acta.estado !== "verificada") continue;
      for (const e of acta.evidencias) {
        const tag = e.tipo === "snapshot" ? e.tag : e.tipo === "diff" ? e.a : null;
        if (tag === null || !rescued.has(tag)) continue;
        out.problemas.push({
          donde: `acta.json → fichas[${f.ficha.id}].promesas[${acta.id}]`,
          mensaje: `${tag} recoge la intervención del Regidor y no prueba lo que hizo el cliente: cita un diff que empiece en ${tag} o marca la promesa tras_intervencion`,
        });
      }
    }
  }
}

export function coherencia(input: CoherenciaInput): Out {
  const out: Out = { problemas: [], avisos: [] };
  timeline(input, out);
  findings(input, out);
  rescuedEvidence(input, out);
  return out;
}
