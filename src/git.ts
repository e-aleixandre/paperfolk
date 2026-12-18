import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { type RepoState, repoNotices } from "./core/integrity.js";
import type { Rehearsal } from "./core/schemas.js";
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

export function repoState(path: string): RepoState {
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
    const status = git(path, ["status", "--porcelain", "--untracked-files=no", "--", "."]);
    return { git: true, head, dirty: status.split("\n").filter((line) => line !== "").length };
  } catch {
    return { git: false };
  }
}

/** The declared checkouts, by the name code references use ("backend", or the repo path). */
export function reposOf(rehearsal: Rehearsal): Array<{ name: string; path: string }> {
  const { repo, repos } = rehearsal.product;
  if (repos !== undefined) {
    return Object.entries(repos).map(([name, path]) => ({
      name: `product.repos.${name}`,
      path,
    }));
  }
  return repo === undefined ? [] : [{ name: `product.repo (${repo})`, path: repo }];
}

/** Notices about every declared checkout of the rehearsal in `dir`. */
export function checkoutNotices(dir: string, rehearsal: Rehearsal): string[] {
  // A missing checkout is reported by the code evidence that cites it.
  return reposOf(rehearsal)
    .map(({ name, path }) => ({ name, path: resolve(dir, path) }))
    .filter(({ path }) => existsSync(path))
    .flatMap(({ name, path }) => repoNotices(name, rehearsal.product.revision, repoState(path)));
}
