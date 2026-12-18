import { createHash, randomBytes } from "node:crypto";
import { closeSync, lstatSync, openSync, readFileSync, readSync, realpathSync } from "node:fs";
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

// Signatures checked on the first 12 bytes; WebP is RIFF….WEBP.
const IMAGE_SIGNATURES: ReadonlyArray<ReadonlyArray<readonly [number, string]>> = [
  [[0, "\x89PNG\r\n\x1a\n"]],
  [[0, "\xff\xd8\xff"]],
  [[0, "GIF87a"]],
  [[0, "GIF89a"]],
  [
    [0, "RIFF"],
    [8, "WEBP"],
  ],
];

/** A regular file inside `root` that starts like a PNG, JPEG, GIF or WebP. */
export function isImageInside(root: string, rel: string): boolean {
  if (!isRegularInside(root, rel)) return false;
  const head = Buffer.alloc(12);
  const fd = openSync(join(root, rel), "r");
  let read = 0;
  try {
    read = readSync(fd, head, 0, 12, 0);
  } finally {
    closeSync(fd);
  }
  const text = head.subarray(0, read).toString("latin1");
  return (
    read === 12 && IMAGE_SIGNATURES.some((sig) => sig.every(([at, s]) => text.startsWith(s, at)))
  );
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
    if (info.isSymbolicLink()) throw new UsageError([`${rel} es un enlace simbólico: no lo sigo`]);
    if (!info.isFile() || !inside(root, path)) {
      throw new UsageError([`${rel} no es un archivo normal dentro del ensayo`]);
    }
    return await readFile(path);
  } catch (error) {
    if (error instanceof UsageError) throw error;
    if (codeOf(error) === "ENOENT") return null;
    throw new UsageError([`no se puede leer ${rel} (${codeOf(error)})`]);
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
    if (info.isSymbolicLink())
      throw new UsageError([`${shown} es un enlace simbólico: no lo sigo`]);
    if (!info.isDirectory()) throw new UsageError([`${shown} existe y no es una carpeta`]);
    return true;
  } catch (error) {
    if (error instanceof UsageError) throw error;
    if (codeOf(error) === "ENOENT") return false;
    throw new UsageError([`no se puede leer ${shown} (${codeOf(error)})`]);
  }
}
