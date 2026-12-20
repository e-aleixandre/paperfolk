import { createHash, randomBytes } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { lstat, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";

// File access of the commands. Everything Paperfolk reads from a rehearsal
// folder must be a regular file that really lives inside it: a symlink, or a
// path that resolves outside the folder, is refused rather than followed.

/** A user-facing failure: printed to stderr, exit code 2. */
export class UsageError extends Error {
  readonly lines: ReadonlyArray<string>;
  constructor(lines: ReadonlyArray<string>) {
    super(lines.join("\n"));
    this.lines = lines;
  }
}

export const codeOf = (error: unknown): string =>
  error instanceof Error && "code" in error ? String(error.code) : "error";

export const sha256 = (data: Buffer | string): string =>
  createHash("sha256").update(data).digest("hex");

function inside(root: string, path: string): boolean {
  const realRoot = realpathSync(root);
  const real = realpathSync(path);
  return real.startsWith(realRoot + sep);
}

/** Whether `path` is `root` itself or lies below it, once symlinks are resolved. */
export function within(root: string, path: string): boolean {
  try {
    const realRoot = realpathSync(root);
    const real = realpathSync(path);
    return real === realRoot || real.startsWith(realRoot + sep);
  } catch {
    return false;
  }
}

/** Whether `rel` is a regular, non-symlinked file inside `root` (sync, for the judge). */
export function isRegularInside(root: string, rel: string): boolean {
  const path = join(root, rel);
  try {
    return lstatSync(path).isFile() && inside(root, path);
  } catch {
    return false;
  }
}

export function readTextInsideSync(root: string, rel: string): string | null {
  return isRegularInside(root, rel) ? readFileSync(join(root, rel), "utf8") : null;
}

/** Reads `rel` inside `root`; null when it does not exist, an error when it is not a plain file. */
export async function readInside(root: string, rel: string): Promise<Buffer | null> {
  const path = join(root, rel);
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink()) throw new UsageError([`${rel} is a symlink: not following it`]);
    if (!info.isFile() || !inside(root, path)) {
      throw new UsageError([`${rel} is not a regular file inside the rehearsal folder`]);
    }
    return await readFile(path);
  } catch (error) {
    if (error instanceof UsageError) throw error;
    if (codeOf(error) === "ENOENT") return null;
    throw new UsageError([`cannot read ${rel} (${codeOf(error)})`]);
  }
}

/**
 * Writes beside the target and renames over it, so a reader never sees a
 * half-written file and a symlink in its place is replaced, never followed.
 */
export async function writeAtomic(path: string, text: string, mode = 0o644): Promise<void> {
  const aside = `${path}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(aside, text, { flag: "wx", mode });
  try {
    await rename(aside, path);
  } catch (error) {
    await rm(aside, { force: true });
    throw error;
  }
}

/** A folder Paperfolk may write into: absent, or a real directory (not a symlink). */
export async function assertPlainDir(path: string, shown: string): Promise<boolean> {
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink()) throw new UsageError([`${shown} is a symlink: not following it`]);
    if (!info.isDirectory()) throw new UsageError([`${shown} exists and is not a folder`]);
    return true;
  } catch (error) {
    if (error instanceof UsageError) throw error;
    if (codeOf(error) === "ENOENT") return false;
    throw new UsageError([`cannot read ${shown} (${codeOf(error)})`]);
  }
}
