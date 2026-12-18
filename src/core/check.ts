import { coherencia } from "./coherence.js";
import { type Cambio, diffSnapshots, underPath } from "./diff.js";
import { type Parsed, type Problem, parseWith } from "./issues.js";
import {
  type Acta,
  ActaSchema,
  type Ensayo,
  type Evidencia,
  type Ficha,
  type FichaActa,
  type Manifest,
  type PromesaActa,
  type PromesaFicha,
  type Seal,
  SealSchema,
} from "./schemas.js";
import { describirDesvio, desvioDe } from "./seal.js";
import { calcularVeredicto, exitFor, type Resultado, type VeredictoCalculado } from "./verdict.js";

// The deterministic judge. It never trusts the record it is given: every
// promise sold must have a stated outcome, every outcome and finding must
// point at evidence that exists, the inputs must match the seal, and the
// verdict is recomputed from the rules and compared with any written one.

export type SnapshotInfo = {
  readonly tag: string;
  readonly taken_at: string;
  readonly after_intervention: boolean;
  readonly reader_sha256: Readonly<Record<string, string>>;
  readonly data: unknown;
};

/** What the shell can tell the judge about the disk, without the judge doing I/O. */
export type EvidenceProbe = {
  /** An image file (by its first bytes), not a symlink, inside the rehearsal folder. */
  image(ruta: string): boolean;
  /** Line count of a file in a declared product checkout, or null when it is not there. */
  codeLines(repo: string, ruta: string): number | null;
  /** Every snapshots/<tag>.json on disk. */
  readonly snapshots: ReadonlyArray<SnapshotInfo>;
  /** Whether snapshots/diff-<de>-<a>.txt exists, so the acta can link to it. */
  diffFile(de: string, a: string): boolean;
};

export type FichaArchivo = { readonly archivo: string; readonly ficha: Ficha };

export type CheckInput = {
  readonly ensayo: Ensayo;
  readonly fichas: ReadonlyArray<FichaArchivo>;
  /** Parsed seal.json, or null when the file is missing. */
  readonly seal: unknown;
  /** Hashes of the sealable files as they are now. */
  readonly manifest: Manifest;
  /** Parsed acta.json, or null when the file is missing. */
  readonly acta: unknown;
  readonly probe: EvidenceProbe;
  /** Integrity notices found by the shell (checkout state, unfilled bets). */
  readonly avisos?: ReadonlyArray<string>;
};

export type FichaEvaluada = {
  readonly ficha: Ficha;
  readonly acta: FichaActa;
  readonly resultados: ReadonlyArray<Resultado>;
  readonly calculo: VeredictoCalculado;
};

export type CheckResult =
  | { readonly ok: false; readonly problemas: ReadonlyArray<Problem> }
  | {
      readonly ok: true;
      readonly acta: Acta;
      readonly seal: Seal;
      readonly fichas: ReadonlyArray<FichaEvaluada>;
      readonly avisos: ReadonlyArray<string>;
      readonly exit: 0 | 1 | 3;
    };

/** Splits a code reference already validated by the schema («path:12» or «path:12-20»). */
export function parseCodeRef(ref: string): { file: string; start: number; end: number } {
  const at = ref.lastIndexOf(":");
  const [start, end] = ref.slice(at + 1).split("-");
  const first = Number(start);
  return { file: ref.slice(0, at), start: first, end: end === undefined ? first : Number(end) };
}

/**
 * A dotted field of snapshot data as comparable text, or null when it is not
 * there. In a text snapshot the field is a fragment: present or not.
 */
export function fieldValue(data: unknown, campo: string): string | null {
  if (typeof data === "string") return data.includes(campo) ? "presente" : null;
  let current: unknown = data;
  for (const key of campo.split(".")) {
    if (typeof current !== "object" || current === null || !Object.hasOwn(current, key)) {
      return null;
    }
    current = Reflect.get(current, key);
  }
  return JSON.stringify(current) ?? "undefined";
}

/** Whether a dotted field exists in snapshot data (or appears in a text snapshot). */
export const hasField = (data: unknown, campo: string): boolean => fieldValue(data, campo) !== null;

/** Which declared checkout a code path belongs to, and the path inside it. */
export function repoDe(
  producto: Ensayo["producto"],
  file: string,
): { readonly repo: string; readonly ruta: string } | string {
  if (producto.repos !== undefined) {
    const slash = file.indexOf("/");
    const name = slash < 0 ? "" : file.slice(0, slash);
    const repo = Object.hasOwn(producto.repos, name) ? producto.repos[name] : undefined;
    if (repo !== undefined) return { repo, ruta: file.slice(slash + 1) };
    const names = Object.keys(producto.repos).join(", ");
    return `${file} no empieza por un repositorio de producto.repos (${names}/…)`;
  }
  if (producto.repo !== undefined) return { repo: producto.repo, ruta: file };
  return `declara producto.repo (o producto.repos) en ensayo.yaml para comprobar ${file}`;
}

type Ctx = {
  readonly input: CheckInput;
  readonly problemas: Problem[];
  readonly avisos: string[];
};

const add = (ctx: Ctx, donde: string, mensaje: string): void => {
  ctx.problemas.push({ donde, mensaje });
};

function codigoProblem(ref: string, ctx: Ctx): string | null {
  const parsed = parseCodeRef(ref);
  const where = repoDe(ctx.input.ensayo.producto, parsed.file);
  if (typeof where === "string") return where;
  if (parsed.end < parsed.start) return `el rango de ${ref} va hacia atrás`;
  const lines = ctx.input.probe.codeLines(where.repo, where.ruta);
  if (lines === null) return `${parsed.file} no existe en el repositorio`;
  return parsed.end > lines
    ? `${ref} apunta más allá del final de ${parsed.file} (${lines} líneas)`
    : null;
}

const snapshotOf = (ctx: Ctx, tag: string): SnapshotInfo | undefined =>
  ctx.input.probe.snapshots.find((s) => s.tag === tag);

const cambiosDe = (before: SnapshotInfo, after: SnapshotInfo, ctx: Ctx): Cambio[] => {
  const { ignore_fields, label_field } = ctx.input.ensayo.snapshot;
  return diffSnapshots(before.data, after.data, ignore_fields, label_field);
};

// The exact path, or a prefix of it; the readable path of the .txt
// («wines[id=7] (Alcorta).soldout») only as a whole, since its label is data.
const cambiaEn = (cambios: ReadonlyArray<Cambio>, cambio: string): boolean =>
  cambios.some((c) => underPath(c.ruta, cambio) || c.legible === cambio);

// The changes are recomputed from the two snapshots, never read from the
// diff file, so a hand-written diff proves nothing.
function diffProblem(de: string, a: string, cambio: string | undefined, ctx: Ctx): string | null {
  const before = snapshotOf(ctx, de);
  const after = snapshotOf(ctx, a);
  const missing = [before === undefined ? de : null, after === undefined ? a : null].filter(
    (tag) => tag !== null,
  );
  if (before === undefined || after === undefined) {
    return `falta snapshots/${missing.join(".json y snapshots/")}.json`;
  }
  if (Date.parse(before.taken_at) >= Date.parse(after.taken_at)) {
    return `${de} no es anterior a ${a}: un diff va del snapshot previo al siguiente`;
  }
  if (!ctx.input.probe.diffFile(de, a)) {
    return `falta snapshots/diff-${de}-${a}.txt: ejecuta paperfolk snapshot ${a} --diff ${de}`;
  }
  const cambios = cambiosDe(before, after, ctx);
  const paths = cambios.map((c) => c.ruta);
  if (cambio === undefined || cambiaEn(cambios, cambio)) return null;
  if (paths.length === 0)
    return `el diff ${de} → ${a} está vacío: no prueba ningún cambio en «${cambio}»`;
  const some = paths.slice(0, 3).map((ruta) => `«${ruta}»`);
  const more = paths.length > 3 ? ` y ${paths.length - 3} más` : "";
  return `el diff ${de} → ${a} no tiene ningún cambio en «${cambio}»: cambia ${some.join(", ")}${more}`;
}

/** Why an evidence cannot be verified on disk, or null when it can. */
function evidenciaProblem(evidencia: Evidencia, ctx: Ctx): string | null {
  switch (evidencia.tipo) {
    case "captura":
      return ctx.input.probe.image(evidencia.ruta)
        ? null
        : `la captura ${evidencia.ruta} no existe o no es una imagen normal dentro del ensayo`;
    case "codigo":
      return codigoProblem(evidencia.ref, ctx);
    case "snapshot": {
      const found = snapshotOf(ctx, evidencia.tag);
      if (found === undefined) {
        return `falta snapshots/${evidencia.tag}.json: ejecuta paperfolk snapshot ${evidencia.tag}`;
      }
      return evidencia.campo === undefined || hasField(found.data, evidencia.campo)
        ? null
        : `el snapshot ${evidencia.tag} no contiene «${evidencia.campo}»`;
    }
    case "diff":
      return diffProblem(evidencia.de, evidencia.a, evidencia.cambio, ctx);
  }
}

function checkEvidencias(list: ReadonlyArray<Evidencia>, donde: string, ctx: Ctx): void {
  list.forEach((evidencia, index) => {
    const problem = evidenciaProblem(evidencia, ctx);
    if (problem !== null) add(ctx, `${donde}.evidencias[${index}]`, problem);
  });
}

// Whether an evidence shows that what this promise names changed: a diff
// whose `cambio` really changes, or a snapshot `campo` whose value differs
// from the first snapshot. With several customers a diff is rarely empty, so
// "something changed" proves nothing about this one.
function pruebaEstado(e: Evidencia, ctx: Ctx): boolean {
  if (e.tipo === "snapshot") {
    const snaps = [...ctx.input.probe.snapshots];
    const first = snaps.sort((x, y) => Date.parse(x.taken_at) - Date.parse(y.taken_at))[0];
    const at = snapshotOf(ctx, e.tag);
    if (e.campo === undefined || first === undefined || at === undefined) return false;
    const now = fieldValue(at.data, e.campo);
    return first.tag !== e.tag && now !== null && now !== fieldValue(first.data, e.campo);
  }
  if (e.tipo !== "diff" || e.cambio === undefined) return false;
  const before = snapshotOf(ctx, e.de);
  const after = snapshotOf(ctx, e.a);
  if (before === undefined || after === undefined) return false;
  return cambiaEn(cambiosDe(before, after, ctx), e.cambio);
}

// A promise that writes state is not verified by what the screen showed: a
// "Saved" toast over a failed write looks the same in a screenshot. This
// holds for a plain verification and for one that needed a delivery setup.
function checkMutacion(promesa: PromesaFicha, pa: PromesaActa, at: string, ctx: Ctx): void {
  if (promesa.muta_estado !== true) return;
  const holds =
    pa.estado === "verificada" ||
    (pa.estado === "tras_intervencion" && pa.intervencion.tipo === "configuracion_entrega");
  if (!holds) return;
  if (pa.evidencias.some((e) => pruebaEstado(e, ctx))) return;
  if (pa.sin_lector === undefined) {
    add(
      ctx,
      at,
      "muta el estado (muta_estado: true) y nada prueba el cambio: cita un diff con cambio (la ruta que cambió) o un snapshot con un campo distinto del primer snapshot, o explica en sin_lector por qué el lector no lo ve",
    );
  } else {
    ctx.avisos.push(
      `${promesa.id} cambia el estado y se dio por buena sin lector: ${pa.sin_lector}`,
    );
  }
}

function evaluarFicha(fichaArchivo: FichaArchivo, fa: FichaActa, ctx: Ctx): FichaEvaluada {
  const { ficha, archivo } = fichaArchivo;
  const donde = `acta.json → fichas[${ficha.id}]`;
  const before = ctx.problemas.length;
  const declared = new Map(ficha.promesas.map((promesa) => [promesa.id, promesa]));
  const resultados: Resultado[] = [];
  for (const pa of fa.promesas) {
    const at = `${donde}.promesas[${pa.id}]`;
    const promesa = declared.get(pa.id);
    if (promesa === undefined) {
      add(
        ctx,
        at,
        `${archivo} no declara esta promesa; las promesas se venden en la ficha, antes de sellar`,
      );
    } else if (resultados.some((r) => r.promesa.id === pa.id)) {
      add(ctx, at, "promesa repetida");
    } else {
      if (pa.estado !== "no_ensayada") checkEvidencias(pa.evidencias, at, ctx);
      checkMutacion(promesa, pa, at, ctx);
      resultados.push({ promesa, acta: pa });
    }
  }
  for (const promesa of ficha.promesas) {
    if (!resultados.some((r) => r.promesa.id === promesa.id)) {
      add(
        ctx,
        donde,
        `falta la promesa ${promesa.id} («${promesa.texto}»): dale estado verificada, fallida, tras_intervencion o no_ensayada`,
      );
    }
  }
  const calculo = calcularVeredicto(resultados, fa.condiciones_entrega);
  const redactado = fa.veredicto_redactado;
  if (
    ctx.problemas.length === before &&
    redactado !== undefined &&
    redactado !== calculo.veredicto
  ) {
    const porque = calculo.motivos.length > 0 ? calculo.motivos : calculo.condiciones;
    const motivo =
      porque.length > 0 ? `: ${porque.map((t) => t.replace(/\.$/, "")).join("; ")}` : "";
    add(
      ctx,
      `${donde}.veredicto_redactado`,
      `dice «${redactado}» pero las reglas dan «${calculo.veredicto}»${motivo}. Corrige los estados o quita veredicto_redactado`,
    );
  }
  return { ficha, acta: fa, resultados, calculo };
}

function evaluarFichas(acta: Acta, ctx: Ctx): FichaEvaluada[] {
  const byId = new Map(ctx.input.fichas.map((f) => [f.ficha.id, f]));
  const out: FichaEvaluada[] = [];
  for (const fa of acta.fichas) {
    const fichaArchivo = byId.get(fa.id);
    if (fichaArchivo === undefined) {
      add(ctx, `acta.json → fichas[${fa.id}]`, "no hay ninguna ficha con ese id en fichas/");
    } else if (out.some((e) => e.ficha.id === fa.id)) {
      add(ctx, `acta.json → fichas[${fa.id}]`, "ficha repetida");
    } else {
      out.push(evaluarFicha(fichaArchivo, fa, ctx));
    }
  }
  for (const { ficha, archivo } of ctx.input.fichas) {
    if (!acta.fichas.some((fa) => fa.id === ficha.id)) {
      add(ctx, "acta.json → fichas", `falta la ficha ${ficha.id} (${archivo})`);
    }
  }
  return out;
}

function checkHallazgos(acta: Acta, ctx: Ctx): void {
  const byId = new Map(ctx.input.fichas.map((f) => [f.ficha.id, f.ficha]));
  const seen = new Set<string>();
  for (const hallazgo of acta.hallazgos) {
    const donde = `acta.json → hallazgos[${hallazgo.id}]`;
    if (seen.has(hallazgo.id)) add(ctx, donde, "hallazgo repetido");
    seen.add(hallazgo.id);
    const ficha = byId.get(hallazgo.ficha);
    if (ficha === undefined) add(ctx, donde, `la ficha ${hallazgo.ficha} no existe`);
    const promesa = hallazgo.promesa;
    if (
      ficha !== undefined &&
      promesa !== undefined &&
      !ficha.promesas.some((p) => p.id === promesa)
    ) {
      add(ctx, donde, `la ficha ${ficha.id} no declara la promesa ${promesa}`);
    }
    checkEvidencias(hallazgo.evidencias, donde, ctx);
  }
  const refs = [
    ...acta.descartados.map((d, i) => ({ ficha: d.ficha, donde: `acta.json → descartados[${i}]` })),
    ...acta.no_ensayado.map((n, i) => ({ ficha: n.ficha, donde: `acta.json → no_ensayado[${i}]` })),
  ];
  for (const ref of refs) {
    if (ref.ficha !== undefined && !byId.has(ref.ficha)) {
      add(ctx, ref.donde, `la ficha ${ref.ficha} no existe`);
    }
  }
}

function parseSeal(input: CheckInput, ctx: Ctx): Seal | null {
  if (input.seal === null) {
    add(ctx, "seal.json", "falta: ejecuta paperfolk seal antes de abrir el navegador");
    return null;
  }
  const parsed: Parsed<Seal> = parseWith(SealSchema, input.seal, "seal.json");
  if (!parsed.ok) {
    ctx.problemas.push(...parsed.problemas);
    return null;
  }
  for (const line of describirDesvio(desvioDe(parsed.value.files, input.manifest))) {
    add(ctx, "seal.json", `${line}: lo sellado ya no es lo ensayado`);
  }
  return parsed.value;
}

export function checkActa(input: CheckInput): CheckResult {
  const ctx: Ctx = { input, problemas: [], avisos: [...(input.avisos ?? [])] };
  const seal = parseSeal(input, ctx);
  if (input.acta === null) {
    add(
      ctx,
      "acta.json",
      "falta: el Regidor lo escribe al cerrar el ensayo (ver SKILL.md, Fase 4)",
    );
    return { ok: false, problemas: ctx.problemas };
  }
  const parsed = parseWith(ActaSchema, input.acta, "acta.json");
  if (!parsed.ok) return { ok: false, problemas: [...ctx.problemas, ...parsed.problemas] };
  const fichas = evaluarFichas(parsed.value, ctx);
  checkHallazgos(parsed.value, ctx);
  if (seal === null || ctx.problemas.length > 0) return { ok: false, problemas: ctx.problemas };
  const { problemas, avisos } = coherencia({
    seal,
    acta: parsed.value,
    fichas,
    snapshots: input.probe.snapshots,
  });
  if (problemas.length > 0) return { ok: false, problemas };
  const exit = exitFor(fichas.map((f) => f.calculo.veredicto));
  return { ok: true, acta: parsed.value, seal, fichas, avisos: [...ctx.avisos, ...avisos], exit };
}
