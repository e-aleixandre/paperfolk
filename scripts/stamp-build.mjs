// Writes dist/build.json after compiling: the package version and, when the
// build runs inside its own git checkout, the commit it was built from and
// whether src/ had uncommitted changes. `paperfolk --version` prints it, so a
// stale dist/ can be told apart from the source next to it.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function git(args) {
  return execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

let commit = null;
let dirty = false;
try {
  // Only this package's own repository counts, never a parent project's.
  if (realpathSync(git(["rev-parse", "--show-toplevel"])) === realpathSync(root)) {
    commit = git(["rev-parse", "--short", "HEAD"]);
    dirty = git(["status", "--porcelain", "--", "src", "templates", "SKILL.md"]) !== "";
  }
} catch {
  commit = null;
}

writeFileSync(
  new URL("../dist/build.json", import.meta.url),
  `${JSON.stringify({ version, commit, dirty }, null, 2)}\n`,
);
