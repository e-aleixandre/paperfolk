// Integrity notices that do not invalidate a record but must be visible in
// it: bets left as the template, and code cited from a checkout that may not
// be the revision rehearsed. The shell gathers the facts (file text, git
// state); the wording lives here so seal and check say the same thing.

import type { Side } from "./schemas.js";

// "<name>", never an autolink (<https://…>) or an HTML comment.
const MARKER = /<(?![!/]|https?:|mailto:)[^<>\n]{1,60}>/g;

/** Template markers still present in bets.md ("<name>", "<YYYY-MM-DD HH:MM>"…). */
export function pendingMarkers(text: string): string[] {
  return [...new Set(text.match(MARKER) ?? [])];
}

/** bets.md is optional; when present it must not be the bare template. */
export function betsNotice(text: string | null): string | null {
  if (text === null) return null;
  const markers = pendingMarkers(text);
  if (markers.length === 0) return null;
  const some = markers.slice(0, 3).join(", ");
  return `bets.md still has ${markers.length} template ${markers.length === 1 ? "marker" : "markers"} (${some}): fill it in or delete it before sealing; without bets the report cannot check them`;
}

export type RepoState =
  | { readonly git: false; readonly noBinary?: boolean }
  | { readonly git: true; readonly head: string; readonly dirty: number };

/** Commit ids named in product.revision ("main@3f2a9c1", "backend@ab12cd3 web@ef45678"). */
export function commitsIn(revision: string): string[] {
  return (revision.match(/\b[0-9a-f]{7,40}\b/gi) ?? []).map((sha) => sha.toLowerCase());
}

/** What makes a checkout's code lines doubtful as evidence of `revision`. */
export function repoNotices(
  name: string,
  revision: string,
  state: RepoState,
  side: Side = "product",
): string[] {
  if (!state.git) {
    const why =
      state.noBinary === true
        ? "git is not installed"
        : "not a git checkout (an export made with git archive?)";
    return [`${name}: ${why}; cannot check that its code is ${revision}`];
  }
  const out: string[] = [];
  const commits = commitsIn(revision);
  const head = state.head.toLowerCase();
  if (commits.length === 0) {
    out.push(
      `${side}.revision ("${revision}") names no commit: cannot check that ${name} (at ${head.slice(0, 7)}) is what ${side === "baseline" ? "is live" : "was rehearsed"}`,
    );
  } else if (!commits.some((sha) => head.startsWith(sha))) {
    out.push(
      `${name} is at ${head.slice(0, 7)}, not at the ${side === "baseline" ? "live" : "rehearsed"} revision (${revision}): the cited lines may not be the ones that run`,
    );
  }
  if (state.dirty > 0) {
    out.push(
      `${name} has ${state.dirty} ${state.dirty === 1 ? "file" : "files"} with uncommitted changes: the cited lines may not be those of ${revision}`,
    );
  }
  return out;
}
