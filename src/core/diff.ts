// Deterministic diff between two state snapshots. It describes what was
// added, removed or changed; it never assigns blame. Object keys are walked
// in sorted order, and arrays whose items all carry a unique scalar `id` are
// matched by that id instead of by position, so reordering a collection is
// not a change. Volatile fields (captured_at, updated_at…) are ignored at
// any depth. With a label field, each id-matched item also gets a readable
// path (wines[id=7] (Alcorta Crianza).soldout); `ruta` stays the exact one
// that evidence cites.

type Base = {
  readonly ruta: string;
  readonly legible?: string;
  /** The added or removed item carries its own label, so its line needs nothing else. */
  readonly etiquetado?: true;
};
export type Cambio =
  | (Base & { readonly tipo: "alta"; readonly despues: unknown })
  | (Base & { readonly tipo: "baja"; readonly antes: unknown })
  | (Base & { readonly tipo: "cambio"; readonly antes: unknown; readonly despues: unknown });

type Registro = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Registro =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Copy without ignored keys and with sorted keys, so equal data prints equal. */
export function canonical(value: unknown, ignore: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) return value.map((item) => canonical(item, ignore));
  if (!isRecord(value)) return value;
  // fromEntries defines own properties, so even a "__proto__" key survives.
  return Object.fromEntries(
    Object.keys(value)
      .filter((key) => !ignore.has(key))
      .sort(compareText)
      .map((key) => [key, canonical(value[key], ignore)]),
  );
}

const join = (base: string, key: string): string => (base === "" ? key : `${base}.${key}`);

// Items matched by id only when every item has a distinct string or number id.
function byId(items: ReadonlyArray<unknown>): Map<string, unknown> | null {
  const out = new Map<string, unknown>();
  for (const item of items) {
    const id = isRecord(item) ? item["id"] : undefined;
    if (typeof id !== "string" && typeof id !== "number") return null;
    const key = String(id);
    if (out.has(key)) return null;
    out.set(key, item);
  }
  return out;
}

// A total order: numeric ids first, by value, then the rest as text.
function sortIds(ids: Iterable<string>): string[] {
  const numeric = (id: string) => /^-?[0-9]+(?:\.[0-9]+)?$/.test(id);
  return [...new Set(ids)].sort((a, b) => {
    const na = numeric(a);
    const nb = numeric(b);
    if (na !== nb) return na ? -1 : 1;
    const byValue = na ? Number(a) - Number(b) : 0;
    return byValue !== 0 ? byValue : compareText(a, b);
  });
}

type Walk = {
  readonly ignore: ReadonlySet<string>;
  readonly label: string | undefined;
  readonly out: Cambio[];
};

// Where a value sits: the exact path, the readable one and whether the item
// at that path is itself labelled.
type At = { readonly ruta: string; readonly legible: string; readonly etiquetado?: true };

function located(at: At): Base {
  const base = at.legible === at.ruta ? { ruta: at.ruta } : { ruta: at.ruta, legible: at.legible };
  return at.etiquetado === true ? { ...base, etiquetado: true } : base;
}

function labelOf(item: unknown, field: string | undefined): string | null {
  if (field === undefined || !isRecord(item)) return null;
  const value = item[field];
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  if (text === "") return null;
  return text.length > 60 ? `${text.slice(0, 59)}…` : text;
}

function diffEntries(
  at: (key: string) => At,
  keys: ReadonlyArray<string>,
  before: ReadonlyMap<string, unknown>,
  after: ReadonlyMap<string, unknown>,
  walk: Walk,
): void {
  for (const key of keys) {
    const path = at(key);
    if (!before.has(key)) {
      const despues = canonical(after.get(key), walk.ignore);
      walk.out.push({ tipo: "alta", ...located(path), despues });
    } else if (!after.has(key)) {
      const antes = canonical(before.get(key), walk.ignore);
      walk.out.push({ tipo: "baja", ...located(path), antes });
    } else {
      visit(path, before.get(key), after.get(key), walk);
    }
  }
}

function visitArrays(
  path: At,
  before: ReadonlyArray<unknown>,
  after: ReadonlyArray<unknown>,
  walk: Walk,
): void {
  const ia = byId(before);
  const ib = byId(after);
  if (ia !== null && ib !== null) {
    const ids = sortIds([...ia.keys(), ...ib.keys()]);
    const at = (id: string): At => {
      const label = labelOf(ib.get(id) ?? ia.get(id), walk.label);
      const ruta = `${path.ruta}[id=${id}]`;
      const legible = `${path.legible}[id=${id}]`;
      if (label === null) return { ruta, legible };
      return { ruta, legible: `${legible} (${label})`, etiquetado: true };
    };
    diffEntries(at, ids, ia, ib, walk);
    return;
  }
  const length = Math.max(before.length, after.length);
  const indexes = Array.from({ length }, (_, index) => String(index));
  const asMap = (items: ReadonlyArray<unknown>) =>
    new Map(items.map((item, index) => [String(index), item]));
  const at = (index: string): At => ({
    ruta: `${path.ruta}[${index}]`,
    legible: `${path.legible}[${index}]`,
  });
  diffEntries(at, indexes, asMap(before), asMap(after), walk);
}

function visit(path: At, before: unknown, after: unknown, walk: Walk): void {
  if (isRecord(before) && isRecord(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((key) => !walk.ignore.has(key))
      .sort(compareText);
    const toMap = (record: Registro) => new Map(Object.entries(record));
    const at = (key: string): At => ({
      ruta: join(path.ruta, key),
      legible: join(path.legible, key),
    });
    diffEntries(at, keys, toMap(before), toMap(after), walk);
    return;
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    visitArrays(path, before, after, walk);
    return;
  }
  const a = canonical(before, walk.ignore);
  const b = canonical(after, walk.ignore);
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    const root = path.ruta === "" ? { ruta: "(raíz)", legible: "(raíz)" } : path;
    walk.out.push({ tipo: "cambio", ...located(root), antes: a, despues: b });
  }
}

export function diffJson(
  before: unknown,
  after: unknown,
  ignore: ReadonlyArray<string>,
  label?: string,
): Cambio[] {
  const walk: Walk = { ignore: new Set(ignore), label, out: [] };
  visit({ ruta: "", legible: "" }, before, after, walk);
  return walk.out;
}

/** Text snapshots: lines only in one side, in their order, as a multiset. */
export function diffLines(before: string, after: string): Cambio[] {
  const count = (lines: ReadonlyArray<string>) => {
    const out = new Map<string, number>();
    for (const line of lines) out.set(line, (out.get(line) ?? 0) + 1);
    return out;
  };
  const a = before.split("\n");
  const b = after.split("\n");
  const inAfter = count(b);
  const inBefore = count(a);
  const out: Cambio[] = [];
  a.forEach((line, index) => {
    const rest = inAfter.get(line) ?? 0;
    if (rest > 0) inAfter.set(line, rest - 1);
    else out.push({ tipo: "baja", ruta: `línea ${index + 1}`, antes: line });
  });
  b.forEach((line, index) => {
    const rest = inBefore.get(line) ?? 0;
    if (rest > 0) inBefore.set(line, rest - 1);
    else out.push({ tipo: "alta", ruta: `línea ${index + 1}`, despues: line });
  });
  return out;
}

/** Diff of two snapshot payloads: by line for text snapshots, structural otherwise. */
export function diffSnapshots(
  before: unknown,
  after: unknown,
  ignore: ReadonlyArray<string>,
  label?: string,
): Cambio[] {
  if (typeof before === "string" && typeof after === "string") return diffLines(before, after);
  return diffJson(before, after, ignore, label);
}

const show = (value: unknown): string => JSON.stringify(value) ?? "undefined";

export function resumenCambios(cambios: ReadonlyArray<Cambio>): string {
  const n = (tipo: Cambio["tipo"]) => cambios.filter((c) => c.tipo === tipo).length;
  return `${n("alta")} altas · ${n("baja")} bajas · ${n("cambio")} cambios`;
}

// A whole record or list added or removed is one short line; its content is
// in the .json diff next to the .txt.
function shown(value: unknown, readable: boolean): string {
  if (Array.isArray(value)) return ` = [${value.length} elementos]`;
  if (isRecord(value)) return readable ? "" : ` = {${Object.keys(value).length} campos}`;
  return ` = ${show(value)}`;
}

export function diffAsText(de: string, a: string, cambios: ReadonlyArray<Cambio>): string {
  const lines = [
    `Paperfolk · diff ${de} → ${a}`,
    resumenCambios(cambios),
    `Detalle completo: diff-${de}-${a}.json`,
    "",
  ];
  for (const cambio of cambios) {
    const ruta = cambio.legible ?? cambio.ruta;
    const readable = cambio.etiquetado === true;
    if (cambio.tipo === "alta") lines.push(`+ ${ruta}${shown(cambio.despues, readable)}`);
    else if (cambio.tipo === "baja") lines.push(`- ${ruta}${shown(cambio.antes, readable)}`);
    else lines.push(`~ ${ruta}: ${show(cambio.antes)} → ${show(cambio.despues)}`);
  }
  if (cambios.length === 0) lines.push("Sin cambios.");
  return `${lines.join("\n")}\n`;
}

/** Whether a change path is `prefix` itself or lies below it. */
export function underPath(ruta: string, prefix: string): boolean {
  return ruta === prefix || ruta.startsWith(`${prefix}.`) || ruta.startsWith(`${prefix}[`);
}
