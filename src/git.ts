import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { baselineDoubt, type RepoState, repoNotices, revisionOf } from "./core/integrity.js";
import type { Doubt } from "./core/origin.js";
import type { Checkouts, Rehearsal, Side } from "./core/schemas.js";
import { codeOf } from "./fsx.js";

// Read-only look at the product checkouts: HEAD and uncommitted files. A
// folder counts as a checkout when it is the top of a git work tree, or a
// subfolder of one with tracked files (a monorepo package); an export
// (git archive) that merely lives inside another repository has no tracked
// files of its own and stays "not git". No optional locks are taken, and
// GIT_* variables from the caller never redirect the query.

function git(cwd: string, args: ReadonlyArray<string>): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  return execFileSync("git", ["--no-optional-locks", "-C", cwd, ...args], {
    encoding: "utf8",
    env,
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 10_000,
  });
}

/** An untracked file also stands for code that is not in the commit, so a baseline counts them. */
export function repoState(path: string, untracked = false): RepoState {
  let top: string;
  try {
    top = git(path, ["rev-parse", "--show-toplevel"]).trim();
  } catch (error) {
    return codeOf(error) === "ENOENT" ? { git: false, noBinary: true } : { git: false };
  }
  try {
    const isTop = realpathSync(top) === realpathSync(path);
    if (!isTop && git(path, ["ls-files", "--", "."]).trim() === "") return { git: false };
    const head = git(path, ["rev-parse", "HEAD"]).trim();
    const files = `--untracked-files=${untracked ? "normal" : "no"}`;
    const status = git(path, ["status", "--porcelain", files, "--", "."]);
    return { git: true, head, dirty: status.split("\n").filter((line) => line !== "").length };
  } catch {
    return { git: false };
  }
}

export type Checkout = {
  /** As a notice names it: "product.repo (../app)" or "baseline.repos.web". */
  readonly name: string;
  /** Its key in repos, or "" for the single repo. */
  readonly key: string;
  /** As the answer names it. */
  readonly label: string;
  /** As declared in rehearsal.yaml. */
  readonly path: string;
  readonly side: Side;
  readonly revision: string;
};

/** The declared checkouts. */
export function reposOf({ product, baseline }: Rehearsal): Checkout[] {
  const of = (side: Side, { repo, repos, revision }: Checkouts & { revision: string }) => {
    const label = `the ${side} checkout`;
    const one = { name: `${side}.repo (${repo})`, key: "", label, side, revision };
    return [
      ...(repo === undefined ? [] : [{ ...one, path: repo }]),
      ...Object.entries(repos ?? {}).map(([name, path]) => ({
        name: `${side}.repos.${name}`,
        key: name,
        label: `${label} of ${name}`,
        path,
        side,
        revision: side === "baseline" ? revisionOf(name, revision) : revision,
      })),
    ];
  };
  return [...of("product", product), ...(baseline === undefined ? [] : of("baseline", baseline))];
}

/** Whether the checked-out commit holds a file: one Git ignores looks clean and is not in it. */
function isCommitted(repo: string, file: string): boolean {
  try {
    git(repo, ["cat-file", "-e", `HEAD:./${file}`]);
    return true;
  } catch {
    return false;
  }
}

/** What git says about every declared checkout of the rehearsal in `dir`. */
export function inspectCheckouts(dir: string, rehearsal: Rehearsal) {
  const notices: string[] = [];
  const live = new Map<string, Doubt>();
  for (const { name, key, label, path, side, revision } of reposOf(rehearsal)) {
    const at = resolve(dir, path);
    // A missing checkout is reported by the code evidence that cites it.
    if (!existsSync(at)) continue;
    const state = repoState(at, side === "baseline");
    notices.push(...repoNotices(name, revision, state, side));
    if (side === "product" || !state.git) continue;
    const doubt = baselineDoubt(label, revision, state);
    live.set(
      key,
      (_, file) =>
        doubt ?? (isCommitted(at, file) ? undefined : `${file} is not committed in ${label}`),
    );
  }
  const doubt: Doubt = (name, file) => live.get(name)?.(name, file);
  return { notices, doubt };
}
