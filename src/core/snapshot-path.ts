// Paths into snapshot data. Plain keys and numeric array indices walk
// like before (summary.tables, restaurants.1.name, restaurants[1].name); a [key=value] selector
// picks the one array item whose key equals value, the same form `diff`
// prints (restaurants[id=abc].dishes[id=xyz].status). Both
// `arr[id=a].x` and `arr.[id=a].x` are accepted. Zero or several matches are
// reported, never guessed.

export type PathLookup =
  | { readonly found: true; readonly value: unknown }
  | { readonly found: false; readonly reason: string };

type Step = { readonly key: string } | { readonly selector: string };

const miss = (reason: string): PathLookup => ({ found: false, reason });

// Splits the path into steps. A bracket holding only digits is an array
// index, any other bracket a selector; empty segments are errors, so a
// stray "." can never resolve to the root and skip a check.
function steps(path: string): Step[] | string {
  const empty = "the path has an empty segment";
  const out: Step[] = [];
  let i = 0;
  while (i < path.length) {
    if (path.charAt(i) === "[") {
      const end = path.indexOf("]", i);
      if (end < 0) return "a [ is never closed";
      const inside = path.slice(i + 1, end);
      out.push(/^[0-9]+$/.test(inside) ? { key: inside } : { selector: inside });
      i = end + 1;
      if (i < path.length && !".[".includes(path.charAt(i))) return "unexpected text after ]";
    } else {
      const stop = path.slice(i).search(/[.[]/);
      const key = stop < 0 ? path.slice(i) : path.slice(i, i + stop);
      if (key === "") return empty;
      out.push({ key });
      i += key.length;
    }
    if (path.charAt(i) === ".") {
      i += 1;
      if (i >= path.length || path.charAt(i) === ".") return empty;
    }
  }
  return out.length === 0 ? empty : out;
}

function select(items: ReadonlyArray<unknown>, selector: string): PathLookup {
  const eq = selector.indexOf("=");
  if (eq < 1) return miss(`"[${selector}]" is not a [key=value] selector`);
  const name = selector.slice(0, eq);
  const wanted = selector.slice(eq + 1);
  const matches = items.filter((item) => {
    if (typeof item !== "object" || item === null || !Object.hasOwn(item, name)) return false;
    const value = Reflect.get(item, name);
    return (typeof value === "string" || typeof value === "number") && String(value) === wanted;
  });
  if (matches.length === 0) return miss(`no item matches [${selector}]`);
  if (matches.length > 1) {
    return miss(`${matches.length} items match [${selector}]: the path must pick exactly one`);
  }
  return { found: true, value: matches[0] };
}

function descend(current: unknown, step: Step): PathLookup {
  if ("selector" in step) {
    if (!Array.isArray(current)) return miss(`[${step.selector}] is not applied to a list`);
    return select(current, step.selector);
  }
  if (typeof current !== "object" || current === null || !Object.hasOwn(current, step.key)) {
    return miss(`there is no "${step.key}"`);
  }
  return { found: true, value: Reflect.get(current, step.key) };
}

export function lookupPath(data: unknown, path: string): PathLookup {
  const list = steps(path);
  if (typeof list === "string") return miss(list);
  let current: unknown = data;
  for (const step of list) {
    const next = descend(current, step);
    if (!next.found) return next;
    current = next.value;
  }
  return { found: true, value: current };
}
