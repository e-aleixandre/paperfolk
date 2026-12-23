// Deterministic diff between two state snapshots. It describes what was
// added, removed or changed; it never assigns blame. Object keys are walked
// in sorted order, and arrays whose items all carry a unique scalar `id` are
// matched by that id instead of by position, so reordering a collection is
// not a change. Volatile fields (captured_at, updated_at…) are ignored at
// any depth. With a label field, each id-matched item also gets a readable
// path (wines[id=7] (Napa Cabernet).soldout); `path` stays the exact one
// that evidence cites.

type Base = {
  readonly path: string;
  readonly readable?: string;
  /** The added or removed item carries its own label, so its line needs nothing else. */
  readonly labeled?: true;
};
export type Change =
  | (Base & { readonly type: "added"; readonly after: unknown })
  | (Base & { readonly type: "removed"; readonly before: unknown })
  | (Base & { readonly type: "changed"; readonly before: unknown; readonly after: unknown });

/** One level of a path, as printed up to there and as the key or position it has in each snapshot. */
export type Step = {
  readonly path: string;
  readonly before: string | undefined;
  readonly after: string | undefined;
};

/** A change with where it sits in the data. Its printed path cannot tell a "." in a key from a level. */
export type LocatedChange = { readonly change: Change; readonly trail: ReadonlyArray<Step> };

type PlainRecord = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is PlainRecord =>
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
  readonly out: LocatedChange[];
};

// Where a value sits: the exact path, the readable one and whether the item
// at that path is itself labelled.
type At = {
  readonly path: string;
  readonly readable: string;
  readonly labeled?: true;
  readonly trail: ReadonlyArray<Step>;
};

// `before` and `after` are undefined where the snapshot does not hold the value.
const step = (parent: At, path: string, before?: string, after?: string): Pick<At, "trail"> => ({
  trail: [...parent.trail, { path, before, after }],
});

function located(at: At): Base {
  const base =
    at.readable === at.path ? { path: at.path } : { path: at.path, readable: at.readable };
  return at.labeled === true ? { ...base, labeled: true } : base;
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
    const { trail } = path;
    if (!before.has(key)) {
      const added = canonical(after.get(key), walk.ignore);
      walk.out.push({ trail, change: { type: "added", ...located(path), after: added } });
    } else if (!after.has(key)) {
      const removed = canonical(before.get(key), walk.ignore);
      walk.out.push({ trail, change: { type: "removed", ...located(path), before: removed } });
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
    const positions = (items: ReadonlyMap<string, unknown>) =>
      new Map([...items.keys()].map((id, index) => [id, String(index)]));
    const pa = positions(ia);
    const pb = positions(ib);
    const at = (id: string): At => {
      const label = labelOf(ib.get(id) ?? ia.get(id), walk.label);
      const exact = `${path.path}[id=${id}]`;
      const readable = `${path.readable}[id=${id}]`;
      const place = step(path, exact, pa.get(id), pb.get(id));
      if (label === null) return { path: exact, readable, ...place };
      return { path: exact, readable: `${readable} (${label})`, labeled: true, ...place };
    };
    diffEntries(at, ids, ia, ib, walk);
    return;
  }
  const length = Math.max(before.length, after.length);
  const indexes = Array.from({ length }, (_, index) => String(index));
  const asMap = (items: ReadonlyArray<unknown>) =>
    new Map(items.map((item, index) => [String(index), item]));
  const at = (index: string): At => {
    const exact = `${path.path}[${index}]`;
    return {
      path: exact,
      readable: `${path.readable}[${index}]`,
      ...step(
        path,
        exact,
        Number(index) < before.length ? index : undefined,
        Number(index) < after.length ? index : undefined,
      ),
    };
  };
  diffEntries(at, indexes, asMap(before), asMap(after), walk);
}

function visit(path: At, before: unknown, after: unknown, walk: Walk): void {
  if (isRecord(before) && isRecord(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((key) => !walk.ignore.has(key))
      .sort(compareText);
    const toMap = (record: PlainRecord) => new Map(Object.entries(record));
    const at = (key: string): At => {
      const exact = join(path.path, key);
      return {
        path: exact,
        readable: join(path.readable, key),
        ...step(
          path,
          exact,
          Object.hasOwn(before, key) ? key : undefined,
          Object.hasOwn(after, key) ? key : undefined,
        ),
      };
    };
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
    const { trail } = path;
    const root = trail.length === 0 ? { path: "(root)", readable: "(root)", trail } : path;
    walk.out.push({ trail, change: { type: "changed", ...located(root), before: a, after: b } });
  }
}

export function locateChanges(
  before: unknown,
  after: unknown,
  ignore: ReadonlyArray<string>,
  label?: string,
): LocatedChange[] {
  if (typeof before === "string" && typeof after === "string") {
    return diffLines(before, after).map((change) => ({ change, trail: [] }));
  }
  const walk: Walk = { ignore: new Set(ignore), label, out: [] };
  visit({ path: "", readable: "", trail: [] }, before, after, walk);
  return walk.out;
}

/** Text snapshots: lines only in one side, in their order, as a multiset. */
export function diffLines(before: string, after: string): Change[] {
  const count = (lines: ReadonlyArray<string>) => {
    const out = new Map<string, number>();
    for (const line of lines) out.set(line, (out.get(line) ?? 0) + 1);
    return out;
  };
  const a = before.split("\n");
  const b = after.split("\n");
  const inAfter = count(b);
  const inBefore = count(a);
  const out: Change[] = [];
  a.forEach((line, index) => {
    const rest = inAfter.get(line) ?? 0;
    if (rest > 0) inAfter.set(line, rest - 1);
    else out.push({ type: "removed", path: `line ${index + 1}`, before: line });
  });
  b.forEach((line, index) => {
    const rest = inBefore.get(line) ?? 0;
    if (rest > 0) inBefore.set(line, rest - 1);
    else out.push({ type: "added", path: `line ${index + 1}`, after: line });
  });
  return out;
}

/** Diff of two snapshot payloads: by line for text snapshots, structural otherwise. */
export function diffSnapshots(
  before: unknown,
  after: unknown,
  ignore: ReadonlyArray<string>,
  label?: string,
): Change[] {
  return locateChanges(before, after, ignore, label).map(({ change }) => change);
}

const show = (value: unknown): string => JSON.stringify(value) ?? "undefined";

export function summarizeChanges(changes: ReadonlyArray<Change>): string {
  const n = (type: Change["type"]) => changes.filter((c) => c.type === type).length;
  return `${n("added")} added · ${n("removed")} removed · ${n("changed")} changed`;
}

// A whole record or list added or removed is one short line; its content is
// in the .json diff next to the .txt.
function shown(value: unknown, labeled: boolean): string {
  if (Array.isArray(value)) return ` = [${value.length} items]`;
  if (isRecord(value)) return labeled ? "" : ` = {${Object.keys(value).length} fields}`;
  return ` = ${show(value)}`;
}

export function diffAsText(from: string, to: string, changes: ReadonlyArray<Change>): string {
  const lines = [
    `Paperfolk · diff ${from} → ${to}`,
    summarizeChanges(changes),
    `Full detail: diff-${from}-${to}.json`,
    "",
  ];
  for (const change of changes) {
    const path = change.readable ?? change.path;
    const labeled = change.labeled === true;
    if (change.type === "added") lines.push(`+ ${path}${shown(change.after, labeled)}`);
    else if (change.type === "removed") lines.push(`- ${path}${shown(change.before, labeled)}`);
    else lines.push(`~ ${path}: ${show(change.before)} → ${show(change.after)}`);
  }
  if (changes.length === 0) lines.push("No changes.");
  return `${lines.join("\n")}\n`;
}

/** Whether a change path is `prefix` itself or lies below it. */
export function underPath(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}.`) || path.startsWith(`${prefix}[`);
}
