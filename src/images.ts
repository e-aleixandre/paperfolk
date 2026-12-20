import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  realpathSync,
} from "node:fs";
import { join } from "node:path";
import { RELATIVE_PATH } from "./core/schemas.js";
import { codeOf, UsageError } from "./fsx.js";

const MIB = 1024 * 1024;

// SVGs are never inserted as markup or linked as active data: documents.
// Refuse active content and external dependencies even in an image context.
function staticSvg(bytes: Buffer): boolean {
  const svg = bytes
    .toString("utf8")
    .trim()
    .replace(/^<\?xml\s[^?]*\?>\s*/, "");
  const active =
    /<\?|<!DOCTYPE|<!ENTITY|<(?:[\w.-]+:)?(?:script|foreignObject|animate\w*|set)\b|\bon\w+\s*=|@import|\b(?:href|src)\s*=\s*["'](?!#)|url\(\s*(?!#)/i;
  return /^<svg[\s/>]/.test(svg) && /(?:<\/svg>|\/>)$/.test(svg) && !active.test(svg);
}

// Detect MIME from the actual signature, including WebP's RIFF….WEBP pair.
function imageType(bytes: Buffer, svg: boolean): string | null {
  if (svg) return staticSvg(bytes) ? "svg+xml" : null;
  if (bytes.length < 12) return null;
  const head = bytes.toString("latin1", 0, 12);
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (head.startsWith("\xff\xd8\xff")) return "jpeg";
  if (/^GIF8[79]a/.test(head)) return "gif";
  if (head.startsWith("RIFF") && head.startsWith("WEBP", 8)) return "webp";
  return null;
}

// Check every component, then verify the opened file is still the regular
// file we inspected. Bound the read itself, not just a preliminary stat.
function openImage(root: string, rel: string): number {
  if (!RELATIVE_PATH.test(rel) || !rel.startsWith("screenshots/")) {
    throw new UsageError([`unsafe screenshot path: ${rel}`]);
  }
  const path = join(realpathSync(root), rel);
  const info = lstatSync(path);
  if (!info.isFile() || realpathSync(path) !== path) {
    throw new UsageError([`${rel}: expected a regular file inside screenshots/ without symlinks`]);
  }
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const opened = fstatSync(fd);
    if (opened.dev !== info.dev || opened.ino !== info.ino || !opened.isFile()) {
      throw new UsageError([`${rel}: screenshot changed while opening it`]);
    }
    return fd;
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}

function readImage(root: string, rel: string, budget?: number) {
  const fd = openImage(root, rel);
  try {
    const svg = /\.svg$/i.test(rel);
    const size = budget === undefined && !svg ? 12 : fstatSync(fd).size;
    if (size > 8 * MIB) throw new UsageError([`${rel}: screenshot exceeds 8 MiB`]);
    if (budget !== undefined && size > budget) {
      throw new UsageError([`${rel}: embedded screenshots exceed 32 MiB in total`]);
    }
    const bytes = Buffer.alloc(size);
    let offset = 0;
    while (offset < size) {
      const n = readSync(fd, bytes, offset, size - offset, offset);
      if (n === 0) throw new UsageError([`${rel}: incomplete image`]);
      offset += n;
    }
    const type = imageType(bytes, svg);
    if (!type) throw new UsageError([`${rel}: expected a screenshot or a static SVG`]);
    return { type, bytes };
  } finally {
    closeSync(fd);
  }
}

export function isImageInside(root: string, rel: string): boolean {
  try {
    readImage(root, rel);
    return true;
  } catch {
    return false;
  }
}

// Use the very bytes checked by the judge for every preview, even when a
// screenshot is cited more than once. Budget each copy in the output.
export function embeddingProbe(root: string) {
  const images = new Map<string, string>();
  const sizes = new Map<string, number>();
  let budget = 32 * MIB;
  function image(rel: string): boolean {
    try {
      let size = sizes.get(rel);
      if (size === undefined) {
        const { type, bytes } = readImage(root, rel, budget);
        images.set(rel, `data:image/${type};base64,${bytes.toString("base64")}`);
        size = bytes.length;
        sizes.set(rel, size);
      }
      if (size > budget)
        throw new UsageError([`${rel}: embedded screenshots exceed 32 MiB in total`]);
      budget -= size;
      return true;
    } catch (error) {
      if (error instanceof UsageError) throw error;
      throw new UsageError([`cannot embed screenshot ${rel} (${codeOf(error)})`]);
    }
  }
  return { image, images };
}
