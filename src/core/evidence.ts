import type { EvidenceProbe } from "./check.js";
import type { Checkouts, Side } from "./schemas.js";

// Evidence that lives on disk: images of the rehearsal, and "path/to/file.ts:12-20"
// inside a declared checkout, of the rehearsed revision or, for the origin of a
// finding, of the live one.

/** Why a screenshot cannot be shown, or null when it can. */
export const imageProblem = (path: string, probe: EvidenceProbe): string | null =>
  probe.image(path)
    ? null
    : `screenshot ${path} does not exist or is not a regular image inside the rehearsal`;

/** Splits a code reference already validated by the schema ("path:12" or "path:12-20"). */
export function parseCodeRef(ref: string): { file: string; start: number; end: number } {
  const at = ref.lastIndexOf(":");
  const [start, end] = ref.slice(at + 1).split("-");
  const first = Number(start);
  return { file: ref.slice(0, at), start: first, end: end === undefined ? first : Number(end) };
}

/** The checkouts a reference is read from. */
export type Source = { readonly side: Side; readonly checkouts: Checkouts };

/** Which declared checkout a code path belongs to ("" is the only one), and the path inside it. */
export function repoFor(
  { side, checkouts }: Source,
  file: string,
): { readonly name: string; readonly repo: string; readonly path: string } | string {
  if (checkouts.repos !== undefined) {
    const slash = file.indexOf("/");
    const name = slash < 0 ? "" : file.slice(0, slash);
    const repo = Object.hasOwn(checkouts.repos, name) ? checkouts.repos[name] : undefined;
    if (repo !== undefined) return { name, repo, path: file.slice(slash + 1) };
    const names = Object.keys(checkouts.repos).join(", ");
    return `${file} does not start with a repository of ${side}.repos (${names}/…)`;
  }
  if (checkouts.repo !== undefined) return { name: "", repo: checkouts.repo, path: file };
  return `declare ${side}.repo (or ${side}.repos) in rehearsal.yaml to check ${file}`;
}

/** Why a code reference cannot be verified in its checkout, or null when it can. */
export function codeProblem(ref: string, source: Source, probe: EvidenceProbe): string | null {
  const parsed = parseCodeRef(ref);
  const target = repoFor(source, parsed.file);
  if (typeof target === "string") return target;
  if (parsed.end < parsed.start) return `the range of ${ref} runs backwards`;
  const lines = probe.codeLines(target.repo, target.path);
  if (lines === null) {
    const where = source.side === "baseline" ? "baseline repository" : "repository";
    return `${parsed.file} does not exist in the ${where}`;
  }
  return parsed.end > lines
    ? `${ref} points past the end of ${parsed.file} (${lines} lines)`
    : null;
}
