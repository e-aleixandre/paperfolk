import {
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanTemp, dropWrittenVerdicts, fixture, paperfolk, tempDir } from "./helpers.js";

afterAll(cleanTemp);
const first = "screenshots/C1/38-published.png";
function ready(): string {
  const dir = fixture("menudeck");
  dropWrittenVerdicts(dir);
  expect(paperfolk(dir, "seal").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
  expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
  return dir;
}
function change(dir: string, path: string): void {
  const json = join(dir, "report.json");
  writeFileSync(json, readFileSync(json, "utf8").replaceAll(first, path));
}

describe("report --embed", () => {
  it("keeps evidence links by default and embeds actual PNG bytes only on request", () => {
    const dir = ready();
    expect(paperfolk(dir, "report").code).toBe(0);
    const plain = readFileSync(join(dir, "report.html"), "utf8");
    expect(plain).toContain(`href="${first}"`);
    expect(plain).not.toMatch(/data:|<img /);
    const out = join(tempDir(), "portable.html");
    expect(paperfolk(dir, "report", "--embed", "--out", out).code).toBe(0);
    const page = readFileSync(out, "utf8");
    expect(page).toContain(
      `<img src="data:image/png;base64,${readFileSync(join(dir, first)).toString("base64")}"`,
    );
    expect(page).not.toMatch(/<script|https?:\/\/|href="[^#]|src="(?!data:image)/);
    expect(page).toContain("img-src &#39;self&#39; data:");
    expect(page.indexOf("Fix first")).toBeLessThan(page.indexOf('<details class="notices">'));
  });

  it("accepts static SVG as image data, never active markup or dependencies", () => {
    const dir = ready();
    const path = "screenshots/C1/test.SVG";
    change(dir, path);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><path d="M0 0L1 1"/></svg>';
    writeFileSync(join(dir, path), svg);
    expect(paperfolk(dir, "report", "--embed").code).toBe(0);
    expect(readFileSync(join(dir, "report.html"), "utf8")).toContain(
      `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
    );
    for (const element of [
      "<script>bad()</script>",
      '<image href="https://example.org/a"/>',
      '<path onload="bad()"/>',
    ]) {
      writeFileSync(join(dir, path), svg.replace("</svg>", `${element}</svg>`));
      expect(paperfolk(dir, "report", "--embed").code).toBe(2);
    }
  });

  it("rejects traversal, missing files and symlinked parents without writing", () => {
    const dir = ready();
    const out = join(dir, "report.html");
    const outside = join(tempDir(), "moved");
    renameSync(join(dir, "screenshots/C1"), outside);
    expect(paperfolk(dir, "report", "--embed").stderr).toContain(
      `cannot embed screenshot ${first} (ENOENT)`,
    );
    symlinkSync(outside, join(dir, "screenshots/C1"));
    expect(paperfolk(dir, "report", "--embed").code).toBe(2);
    rmSync(join(dir, "screenshots/C1"));
    change(dir, "screenshots/../../escape.png");
    const unsafe = paperfolk(dir, "report", "--embed");
    expect(unsafe.code).toBe(2);
    expect(unsafe.stderr).toContain('relative path with no ".."');
    expect(existsSync(out)).toBe(false);
  });

  it("refuses oversized evidence before reading the whole file", () => {
    const dir = ready();
    truncateSync(join(dir, first), 8 * 1024 * 1024 + 1);
    const result = paperfolk(dir, "report", "--embed");
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(`${first}: screenshot exceeds 8 MiB`);
    expect(existsSync(join(dir, "report.html"))).toBe(false);
  });
});

// One white pixel in each format, so signatures, MIME and payload are tested together.
const pixels = {
  jpeg: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AL+AD//Z",
  webp: "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/vz0AAA=",
  gif: "R0lGODdhAQABAIEAAP///wAAAAAAAAAAACwAAAAAAQABAAAIBAABBAQAOw==",
};

it("uses the correct image MIME and preserves the payload for all raster formats", () => {
  const dir = ready();
  let previous = first;
  for (const [suffix, mime] of [
    ["jpg", "jpeg"],
    ["JPEG", "jpeg"],
    ["webp", "webp"],
    ["gif", "gif"],
  ] as const) {
    const path = `screenshots/C1/pixel.${suffix}`;
    writeFileSync(join(dir, path), Buffer.from(pixels[mime], "base64"));
    const json = join(dir, "report.json");
    writeFileSync(json, readFileSync(json, "utf8").replaceAll(previous, path));
    previous = path;
    expect(paperfolk(dir, "report", "--embed").code).toBe(0);
    expect(readFileSync(join(dir, "report.html"), "utf8")).toContain(
      `src="data:image/${mime};base64,${pixels[mime]}"`,
    );
  }
});

it("counts repeated previews toward the overall size limit", () => {
  const dir = ready();
  truncateSync(join(dir, first), 8 * 1024 * 1024);
  const json = join(dir, "report.json");
  writeFileSync(json, readFileSync(json, "utf8").replace(/screenshots\/[^"]+\.png/g, first));
  const run = paperfolk(dir, "report", "--embed");
  expect(run.code).toBe(2);
  expect(run.stderr).toContain("embedded screenshots exceed 32 MiB in total");
});
