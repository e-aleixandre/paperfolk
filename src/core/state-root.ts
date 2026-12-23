import { type LocatedChange, locateChanges, type Step } from "./diff.js";
import type { Sheet } from "./schemas.js";
import { lookupPath, type PathLookup } from "./snapshot-path.js";

// Evidence from the wrong customer: one reader usually returns every customer,
// so a real change of one of them could pass as proof for another. A sheet
// that says where its data lives (state_root) only accepts what sits inside it.
// That is decided by position in each snapshot, never by comparing printed
// paths: a list may be reordered, and a key may contain "." or "[".

export type Rooted = Sheet & { readonly state_root: string };
export const isRooted = (sheet: Sheet | undefined): sheet is Rooted =>
  sheet?.state_root !== undefined;

type Keys = ReadonlyArray<string | undefined>;
const startsWith = (keys: Keys, prefix: Keys): boolean =>
  prefix.length <= keys.length && prefix.every((key, index) => key === keys[index]);

const rootOf = (sheet: Rooted): string => `${sheet.state_root}, the state_root of ${sheet.id}`;

const unnamed = (what: "a change" | "a field", sheet: Rooted): string =>
  `cites the state of every customer: add ${what} inside ${rootOf(sheet)}`;

const outside = (cited: string, sheet: Rooted): string =>
  `"${cited}" is not inside ${rootOf(sheet)}: cite a change of that customer's own data, or a snapshot with a field inside that root`;

function nowhere(root: PathLookup, sheet: Rooted): string | null {
  if (root.found) return null;
  return `cannot tell whose data this is: ${rootOf(sheet)}, picks nothing there (${root.reason}). Each customer needs its own id, or a key without "." or "["`;
}

/** Why a snapshot field is not about this sheet's customer, or null when it is. */
export function fieldRootProblem(
  data: unknown,
  field: string | undefined,
  sheet: Rooted,
): string | null {
  if (field === undefined) return unnamed("a field", sheet);
  const root = lookupPath(data, sheet.state_root);
  const cited = lookupPath(data, field);
  if (root.found && cited.found && startsWith(cited.at, root.at)) return null;
  return nowhere(root, sheet) ?? outside(field, sheet);
}

/** The levels a citation covers in one change, or none when it does not name it. */
function placeOf({ change, trail }: LocatedChange, cited: string): ReadonlyArray<Step> {
  if (change.readable === cited) return trail;
  return trail.slice(0, trail.findIndex((step) => step.path === cited) + 1);
}

/** Why the cited change is not about this sheet's customer, or null when it is. */
export function changeRootProblem(
  changes: ReadonlyArray<LocatedChange>,
  cited: string | undefined,
  data: { readonly before: unknown; readonly after: unknown },
  sheet: Rooted,
): string | null {
  if (cited === undefined) return unnamed("a change", sheet);
  const before = lookupPath(data.before, sheet.state_root);
  const after = lookupPath(data.after, sheet.state_root);
  const within = (keys: Keys, root: PathLookup): boolean =>
    // An item added or removed has no place in the other snapshot.
    keys.includes(undefined) || (root.found && startsWith(keys, root.at));
  const places = changes.map((c) => placeOf(c, cited)).filter((place) => place.length > 0);
  const inside = places.filter(
    (place) =>
      within(
        place.map((step) => step.before),
        before,
      ) &&
      within(
        place.map((step) => step.after),
        after,
      ),
  );
  if (places.length === 0) {
    return `nothing changed at "${cited}": the diff only prints something like it because a key has "." or "[" in its name. Cite a change inside ${rootOf(sheet)}`;
  }
  if (inside.length === places.length) return null;
  if (inside.length === 0) {
    return (before.found ? null : nowhere(after, sheet)) ?? outside(cited, sheet);
  }
  return `"${cited}" names changes inside and outside ${rootOf(sheet)}: cite a snapshot with a field inside that root`;
}

/** Whether a field of this customer differs from what the same customer had in the first snapshot. */
export function changedInRoot(
  first: unknown,
  now: unknown,
  field: string,
  sheet: Rooted,
  ignore: ReadonlyArray<string>,
): boolean {
  const cited = lookupPath(now, field);
  const root = lookupPath(now, sheet.state_root);
  if (!cited.found || !root.found) return false;
  const keysOf = ({ trail }: LocatedChange): Keys => trail.map((step) => step.after);
  const was = lookupPath(first, sheet.state_root);
  // Not there before: a new customer only if the diff sees it appear.
  if (!was.found) {
    return locateChanges(first, now, ignore).some((c) => startsWith(root.at, keysOf(c)));
  }
  const inside = cited.at.slice(root.at.length);
  return locateChanges(was.value, root.value, ignore).some(
    (c) => startsWith(keysOf(c), inside) || startsWith(inside, keysOf(c)),
  );
}
