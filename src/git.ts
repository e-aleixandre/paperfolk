import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { avisosRepo, type EstadoRepo } from "./core/integridad.js";
import type { Ensayo } from "./core/schemas.js";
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

export function estadoRepo(path: string): EstadoRepo {
  let top: string;
  try {
    top = git(path, ["rev-parse", "--show-toplevel"]).trim();
  } catch (error) {
    return codeOf(error) === "ENOENT" ? { git: false, sinBinario: true } : { git: false };
  }
  try {
    const isTop = realpathSync(top) === realpathSync(path);
    if (!isTop && git(path, ["ls-files", "--", "."]).trim() === "") return { git: false };
    const head = git(path, ["rev-parse", "HEAD"]).trim();
    const status = git(path, ["status", "--porcelain", "--untracked-files=no", "--", "."]);
    return { git: true, head, sucios: status.split("\n").filter((line) => line !== "").length };
  } catch {
    return { git: false };
  }
}

/** The declared checkouts, by the name code paths use («backend», or the repo path). */
export function reposDe(ensayo: Ensayo): Array<{ nombre: string; ruta: string }> {
  const { repo, repos } = ensayo.producto;
  if (repos !== undefined) {
    return Object.entries(repos).map(([nombre, ruta]) => ({
      nombre: `producto.repos.${nombre}`,
      ruta,
    }));
  }
  return repo === undefined ? [] : [{ nombre: `producto.repo (${repo})`, ruta: repo }];
}

/** Notices about every declared checkout of the rehearsal in `dir`. */
export function avisosCheckouts(dir: string, ensayo: Ensayo): string[] {
  // A missing checkout is reported by the code evidence that cites it.
  return reposDe(ensayo)
    .map(({ nombre, ruta }) => ({ nombre, path: resolve(dir, ruta) }))
    .filter(({ path }) => existsSync(path))
    .flatMap(({ nombre, path }) => avisosRepo(nombre, ensayo.producto.revision, estadoRepo(path)));
}
