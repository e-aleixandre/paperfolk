import type { Manifest } from "./schemas.js";

export type Drift = {
  readonly changed: ReadonlyArray<string>;
  readonly added: ReadonlyArray<string>;
  readonly removed: ReadonlyArray<string>;
};

/** What changed between the sealed hashes and the files on disk now. */
export function driftOf(sealed: Manifest, current: Manifest): Drift {
  const names = [...new Set([...Object.keys(sealed), ...Object.keys(current)])].sort();
  const changed: string[] = [];
  const added: string[] = [];
  const removed: string[] = [];
  for (const name of names) {
    const before = sealed[name];
    const now = current[name];
    if (before === undefined) added.push(name);
    else if (now === undefined) removed.push(name);
    else if (before !== now) changed.push(name);
  }
  return { changed, added, removed };
}

export const hasDrift = (drift: Drift): boolean =>
  drift.changed.length + drift.added.length + drift.removed.length > 0;

export function describeDrift(drift: Drift): string[] {
  return [
    ...drift.changed.map((name) => `${name} changed after sealing`),
    ...drift.added.map((name) => `${name} appeared after sealing`),
    ...drift.removed.map((name) => `${name} disappeared after sealing`),
  ];
}
