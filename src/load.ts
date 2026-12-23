import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import type { SheetFile } from "./core/check.js";
import { formatProblem, type Problem, parseWith } from "./core/issues.js";
import { type Manifest, type Rehearsal, RehearsalSchema, SheetSchema } from "./core/schemas.js";
import { assertPlainDir, readInside, sha256, UsageError } from "./fsx.js";

// Loading of a rehearsal folder: every problem in rehearsal.yaml and in every
// sheet is collected before failing, so one run of `seal` lists them all.

export const OPTIONAL_SEALED = ["bets.md", "arm-a.md"] as const;

type Loaded<T> = { value: T | null; problems: Problem[] };

function parseText(text: string, file: string, kind: "yaml" | "json"): Loaded<unknown> {
  try {
    return { value: kind === "yaml" ? parseYaml(text) : JSON.parse(text), problems: [] };
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return { value: null, problems: [{ where: file, message: `cannot read: ${reason}` }] };
  }
}

export async function loadJson(root: string, rel: string): Promise<unknown> {
  const raw = await readInside(root, rel);
  return raw === null ? null : parseJson(raw, rel);
}

export function parseJson(raw: Buffer, rel: string): unknown {
  const parsed = parseText(raw.toString("utf8"), rel, "json");
  if (parsed.problems.length > 0) throw new UsageError(parsed.problems.map(formatProblem));
  return parsed.value;
}

async function loadRehearsalFile(root: string): Promise<Loaded<Rehearsal>> {
  const raw = await readInside(root, "rehearsal.yaml");
  if (raw === null) {
    return {
      value: null,
      problems: [
        { where: "rehearsal.yaml", message: "missing: create the folder with npx paperfolk init" },
      ],
    };
  }
  const text = parseText(raw.toString("utf8"), "rehearsal.yaml", "yaml");
  if (text.problems.length > 0) return { value: null, problems: text.problems };
  const parsed = parseWith(RehearsalSchema, text.value, "rehearsal.yaml");
  return parsed.ok
    ? { value: parsed.value, problems: [] }
    : { value: null, problems: [...parsed.problems] };
}

export async function sheetFiles(root: string): Promise<string[]> {
  if (!(await assertPlainDir(join(root, "sheets"), "sheets/"))) return [];
  const names = await readdir(join(root, "sheets"));
  return names
    .filter((name) => /^[^.].*\.ya?ml$/i.test(name))
    .sort()
    .map((name) => `sheets/${name}`);
}

async function loadSheetFiles(root: string): Promise<Loaded<SheetFile[]>> {
  const files = await sheetFiles(root);
  if (files.length === 0) {
    return {
      value: null,
      problems: [{ where: "sheets/", message: "no sheet .yaml file found" }],
    };
  }
  const problems: Problem[] = [];
  const sheets: SheetFile[] = [];
  for (const file of files) {
    const raw = await readInside(root, file);
    const text = parseText(raw?.toString("utf8") ?? "", file, "yaml");
    const parsed = text.problems.length > 0 ? null : parseWith(SheetSchema, text.value, file);
    problems.push(...text.problems);
    if (parsed !== null && !parsed.ok) problems.push(...parsed.problems);
    if (parsed?.ok) {
      const twin = sheets.find((s) => s.sheet.id === parsed.value.id);
      if (twin !== undefined) {
        problems.push({
          where: file,
          message: `repeats id ${parsed.value.id} from ${twin.file}`,
        });
      }
      sheets.push({ file, sheet: parsed.value });
    }
  }
  return { value: sheets, problems };
}

export type LoadedRehearsal = { rehearsal: Rehearsal; sheets: SheetFile[] };

/** Loads and validates rehearsal.yaml and every sheet, or fails listing every problem. */
export async function loadRehearsal(root: string): Promise<LoadedRehearsal> {
  const rehearsal = await loadRehearsalFile(root);
  const sheets = await loadSheetFiles(root);
  const problems = [...rehearsal.problems, ...sheets.problems];
  if (rehearsal.value?.snapshot.format === "text") {
    for (const { file, sheet } of sheets.value ?? []) {
      if (sheet.state_root === undefined) continue;
      problems.push({
        where: `${file} → state_root`,
        message: "needs snapshot.format json in rehearsal.yaml: a text snapshot has no paths",
      });
    }
  }
  if (rehearsal.value === null || sheets.value === null || problems.length > 0) {
    throw new UsageError(problems.map(formatProblem));
  }
  return { rehearsal: rehearsal.value, sheets: sheets.value };
}

export async function loadRehearsalConfig(root: string): Promise<Rehearsal> {
  const rehearsal = await loadRehearsalFile(root);
  if (rehearsal.value === null) throw new UsageError(rehearsal.problems.map(formatProblem));
  return rehearsal.value;
}

/** SHA-256 of every sealable file present now. */
export async function currentManifest(root: string): Promise<Manifest> {
  const names = ["rehearsal.yaml", ...(await sheetFiles(root)), ...OPTIONAL_SEALED];
  const out: Manifest = {};
  for (const name of names) {
    const raw = await readInside(root, name);
    if (raw !== null) out[name] = sha256(raw);
  }
  return out;
}
