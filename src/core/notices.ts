import { runLabel } from "./html.js";

// Checkout diagnostics in the terminal include the checkout path and revision.
// A shared report needs the reason, not the location of someone's working tree.
export function conciseNote(line: string): string {
  const live = line.startsWith("baseline.") ? "baseline " : "";
  if (line.includes(": not a git checkout")) return `${live}repository is not a git checkout`;
  if (line.includes(": git is not installed")) return "git is not installed";
  if (/^(?:product|baseline)\.revision \(/.test(line)) {
    return `the ${live}revision names no commit to check`;
  }
  const other = /, not at the (rehearsed|live) revision \(/.exec(line)?.[1];
  if (other !== undefined) {
    return `${live}checkout differs from the ${other} revision; cited lines may have changed`;
  }
  if (line.startsWith("the rehearsals are not of the same revision (")) {
    return "the rehearsals span multiple revisions";
  }
  if (line.startsWith("map.yaml is for ")) return "some rehearsals differ from the map revision";
  return line
    .replace(/^(?:product|baseline)\.repo \(.*\) has /, `${live}repository has `)
    .replace(
      /with uncommitted changes: the cited lines may not be those of .*/,
      "with uncommitted changes",
    );
}

/** Count runs, not repositories or repeated notices in one run. */
export function runNotices(
  runs: readonly { name: string; notices: readonly string[] }[],
): string[] {
  const groups = new Map<string, Set<string>>();
  for (const run of runs) {
    for (const line of run.notices) {
      const note = conciseNote(line);
      const names = groups.get(note) ?? new Set<string>();
      names.add(run.name);
      groups.set(note, names);
    }
  }
  return Array.from(groups, ([note, names]) => {
    const who = names.size === 1 ? runLabel([...names].join("")) : `${names.size} runs`;
    return `${who}: ${note}`;
  });
}
