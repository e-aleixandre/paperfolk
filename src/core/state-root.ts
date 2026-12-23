import type { CheckInput } from "./check.js";
import { diffSnapshots, underPath } from "./diff.js";
import type { Evidence, Sheet } from "./schemas.js";
import { lookupPath } from "./snapshot-path.js";

// Evidence from the wrong customer: one reader usually returns every customer,
// so a real change of one of them could pass as proof for another. A sheet
// that says where its data lives (state_root) only accepts paths inside it.

// Null when the path is not in this snapshot (an item added or removed).
function insideRoot(data: unknown, path: string, root: string): boolean | null {
  const found = lookupPath(data, path);
  if (!found.found) return null;
  const top = lookupPath(data, root);
  return top.found && top.at.every((step, index) => found.at[index] === step);
}

// By what the paths point at, so wines[0], wines.0 and wines[id=7] are the same
// place. As written first: a key that holds a "." cannot be looked up.
function belongs(snapshots: ReadonlyArray<unknown>, path: string, root: string): boolean {
  if (underPath(path, root)) return true;
  const seen = snapshots.map((data) => insideRoot(data, path, root)).filter((x) => x !== null);
  return seen.length > 0 && seen.every(Boolean);
}

/** Why evidence that exists is not about this sheet's customer, or null when it may be. */
export function rootProblem(e: Evidence, sheet: Sheet, input: CheckInput): string | null {
  const root = sheet.state_root;
  if (root === undefined || (e.type !== "diff" && e.type !== "snapshot")) return null;
  const mine = `${root}, the state_root of ${sheet.id}`;
  const cited = e.type === "diff" ? e.change : e.field;
  if (cited === undefined) {
    const missing = e.type === "diff" ? "a change" : "a field";
    return `cites the state of every customer: add ${missing} inside ${mine}`;
  }
  const tags = e.type === "diff" ? [e.from, e.to] : [e.tag];
  const data = tags.map((tag) => input.probe.snapshots.find((s) => s.tag === tag)?.data);
  const { ignore_fields, label_field } = input.rehearsal.snapshot;
  // A change may be cited by its readable path, which only the diff can place.
  const labelled =
    e.type === "diff" && label_field !== undefined
      ? diffSnapshots(data[0], data[1], ignore_fields, label_field)
      : [];
  const path = labelled.find((c) => c.readable === cited)?.path ?? cited;
  if (belongs(data, path, root)) return null;
  return `"${cited}" is not inside ${mine}: cite a path of that customer's own data`;
}
