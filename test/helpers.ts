import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// End-to-end helpers: every command is run through the compiled binary,
// exactly as a team would run it after `npx paperfolk`.

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const CLI = join(ROOT, "dist", "cli.js");

export type Run = { code: number | null; stdout: string; stderr: string };

export function paperfolk(cwd: string, ...args: string[]): Run {
  const result = spawnSync(CLI, args, { cwd, encoding: "utf8", timeout: 30_000 });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

const made: string[] = [];

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "paperfolk-test-"));
  made.push(dir);
  return dir;
}

export function cleanTemp(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** A writable copy of a fixture rehearsal, next to a copy of its product repo. */
export function fixture(name: "tablegrid" | "menudeck"): string {
  const base = tempDir();
  const dir = join(base, name);
  cpSync(join(ROOT, "test", "fixtures", name), dir, { recursive: true });
  cpSync(join(ROOT, "test", "fixtures", `${name}-repo`), join(base, `${name}-repo`), {
    recursive: true,
  });
  return dir;
}

export function editJson(path: string, edit: (value: Record<string, unknown>) => void): void {
  const value: Record<string, unknown> = JSON.parse(readFileSync(path, "utf8"));
  edit(value);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

/** Drops every written verdict from report.json, leaving the rules to decide. */
export function dropWrittenVerdicts(dir: string): void {
  editJson(join(dir, "report.json"), (report) => {
    const sheets = report["sheets"];
    if (!Array.isArray(sheets)) throw new Error("fixture without sheets");
    for (const sheet of sheets) Reflect.deleteProperty(sheet, "written_verdict");
  });
}

export function json(run: Run): Record<string, unknown> {
  return JSON.parse(run.stdout);
}
