// Deterministic diff between two state snapshots. It describes what was
// added, removed or changed; it never assigns blame. Object keys are walked
// in sorted order, and arrays whose items all carry a unique scalar `id` are
// matched by that id instead of by position, so reordering a collection is
// not a change. Volatile fields (captured_at, updated_at…) are ignored at
// any depth.

export type Cambio =
  | { readonly tipo: "alta"; readonly ruta: string; readonly despues: unknown }
  | { readonly tipo: "baja"; readonly ruta: string; readonly antes: unknown }
  | {
      readonly tipo: "cambio";
      readonly ruta: string;
      readonly antes: unknown;
      readonly despues: unknown;
    };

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

type Walk = { readonly ignore: ReadonlySet<string>; readonly out: Cambio[] };

function diffEntries(
  ruta: (key: string) => string,
  keys: ReadonlyArray<string>,
  before: ReadonlyMap<string, unknown>,
  after: ReadonlyMap<string, unknown>,
  walk: Walk,
): void {
  for (const key of keys) {
    const path = ruta(key);
    if (!before.has(key)) {
      walk.out.push({ tipo: "alta", ruta: path, despues: canonical(after.get(key), walk.ignore) });
    } else if (!after.has(key)) {
      walk.out.push({ tipo: "baja", ruta: path, antes: canonical(before.get(key), walk.ignore) });
    } else {
      visit(path, before.get(key), after.get(key), walk);
    }
  }
}

function visitArrays(
  path: string,
  before: ReadonlyArray<unknown>,
  after: ReadonlyArray<unknown>,
  walk: Walk,
): void {
  const ia = byId(before);
  const ib = byId(after);
  if (ia !== null && ib !== null) {
    const ids = sortIds([...ia.keys(), ...ib.keys()]);
    diffEntries((id) => `${path}[id=${id}]`, ids, ia, ib, walk);
    return;
  }
  const length = Math.max(before.length, after.length);
  const indexes = Array.from({ length }, (_, index) => String(index));
  const asMap = (items: ReadonlyArray<unknown>) =>
    new Map(items.map((item, index) => [String(index), item]));
  diffEntries((index) => `${path}[${index}]`, indexes, asMap(before), asMap(after), walk);
}

function visit(path: string, before: unknown, after: unknown, walk: Walk): void {
  if (isRecord(before) && isRecord(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((key) => !walk.ignore.has(key))
      .sort(compareText);
    const toMap = (record: Registro) => new Map(Object.entries(record));
    diffEntries((key) => join(path, key), keys, toMap(before), toMap(after), walk);
    return;
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    visitArrays(path, before, after, walk);
    return;
  }
  const a = canonical(before, walk.ignore);
  const b = canonical(after, walk.ignore);
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    walk.out.push({ tipo: "cambio", ruta: path === "" ? "(raíz)" : path, antes: a, despues: b });
  }
}

export function diffJson(before: unknown, after: unknown, ignore: ReadonlyArray<string>): Cambio[] {
  const walk: Walk = { ignore: new Set(ignore), out: [] };
  visit("", before, after, walk);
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
): Cambio[] {
  if (typeof before === "string" && typeof after === "string") return diffLines(before, after);
  return diffJson(before, after, ignore);
}

const show = (value: unknown): string => JSON.stringify(value) ?? "undefined";

export function resumenCambios(cambios: ReadonlyArray<Cambio>): string {
  const n = (tipo: Cambio["tipo"]) => cambios.filter((c) => c.tipo === tipo).length;
  return `${n("alta")} altas · ${n("baja")} bajas · ${n("cambio")} cambios`;
}

export function diffAsText(de: string, a: string, cambios: ReadonlyArray<Cambio>): string {
  const lines = [`Paperfolk · diff ${de} → ${a}`, resumenCambios(cambios), ""];
  for (const cambio of cambios) {
    if (cambio.tipo === "alta") lines.push(`+ ${cambio.ruta} = ${show(cambio.despues)}`);
    else if (cambio.tipo === "baja") lines.push(`- ${cambio.ruta} = ${show(cambio.antes)}`);
    else lines.push(`~ ${cambio.ruta}: ${show(cambio.antes)} → ${show(cambio.despues)}`);
  }
  if (cambios.length === 0) lines.push("Sin cambios.");
  return `${lines.join("\n")}\n`;
}

/** Whether a change path is `prefix` itself or lies below it. */
export function underPath(ruta: string, prefix: string): boolean {
  return ruta === prefix || ruta.startsWith(`${prefix}.`) || ruta.startsWith(`${prefix}[`);
}
