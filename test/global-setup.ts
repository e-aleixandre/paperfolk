import { execFileSync } from "node:child_process";
import { chmodSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The end-to-end tests run the compiled binary, so compile src/ once before
// any test file starts: dist/ is never stale.
export default function setup(): void {
  const root = fileURLToPath(new URL("../", import.meta.url));
  rmSync(join(root, "dist"), { recursive: true, force: true });
  const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
  execFileSync(process.execPath, [tsc, "-p", "tsconfig.build.json"], {
    cwd: root,
    stdio: "inherit",
  });
  execFileSync(process.execPath, [join(root, "scripts", "stamp-build.mjs")], { cwd: root });
  chmodSync(join(root, "dist", "cli.js"), 0o755);
}
