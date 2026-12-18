import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import type { FichaArchivo } from "./core/check.js";
import { formatProblem, type Problem, parseWith } from "./core/issues.js";
import { type Ensayo, EnsayoSchema, FichaSchema, type Manifest } from "./core/schemas.js";
import { assertPlainDir, readInside, sha256, UsageError } from "./fsx.js";

// Loading of a rehearsal folder: every problem in ensayo.yaml and in every
// ficha is collected before failing, so one run of `seal` lists them all.

export const OPTIONAL_SEALED = ["apuestas.md", "brazo-a.md"] as const;

type Loaded<T> = { value: T | null; problemas: Problem[] };

function parseText(text: string, file: string, kind: "yaml" | "json"): Loaded<unknown> {
  try {
    return { value: kind === "yaml" ? parseYaml(text) : JSON.parse(text), problemas: [] };
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return { value: null, problemas: [{ donde: file, mensaje: `no se puede leer: ${reason}` }] };
  }
}

export async function loadJson(root: string, rel: string): Promise<unknown> {
  const raw = await readInside(root, rel);
  if (raw === null) return null;
  const parsed = parseText(raw.toString("utf8"), rel, "json");
  if (parsed.problemas.length > 0) throw new UsageError(parsed.problemas.map(formatProblem));
  return parsed.value;
}

async function loadEnsayoFile(root: string): Promise<Loaded<Ensayo>> {
  const raw = await readInside(root, "ensayo.yaml");
  if (raw === null) {
    return {
      value: null,
      problemas: [
        { donde: "ensayo.yaml", mensaje: "no existe: crea la carpeta con paperfolk init" },
      ],
    };
  }
  const text = parseText(raw.toString("utf8"), "ensayo.yaml", "yaml");
  if (text.problemas.length > 0) return { value: null, problemas: text.problemas };
  const parsed = parseWith(EnsayoSchema, text.value, "ensayo.yaml");
  return parsed.ok
    ? { value: parsed.value, problemas: [] }
    : { value: null, problemas: [...parsed.problemas] };
}

export async function fichaFiles(root: string): Promise<string[]> {
  if (!(await assertPlainDir(join(root, "fichas"), "fichas/"))) return [];
  const names = await readdir(join(root, "fichas"));
  return names
    .filter((name) => /^[^.].*\.ya?ml$/i.test(name))
    .sort()
    .map((name) => `fichas/${name}`);
}

async function loadFichaFiles(root: string): Promise<Loaded<FichaArchivo[]>> {
  const files = await fichaFiles(root);
  if (files.length === 0) {
    return {
      value: null,
      problemas: [{ donde: "fichas/", mensaje: "no hay ninguna ficha .yaml" }],
    };
  }
  const problemas: Problem[] = [];
  const fichas: FichaArchivo[] = [];
  for (const archivo of files) {
    const raw = await readInside(root, archivo);
    const text = parseText(raw?.toString("utf8") ?? "", archivo, "yaml");
    const parsed = text.problemas.length > 0 ? null : parseWith(FichaSchema, text.value, archivo);
    problemas.push(...text.problemas);
    if (parsed !== null && !parsed.ok) problemas.push(...parsed.problemas);
    if (parsed?.ok) {
      const twin = fichas.find((f) => f.ficha.id === parsed.value.id);
      if (twin !== undefined) {
        problemas.push({
          donde: archivo,
          mensaje: `repite el id ${parsed.value.id} de ${twin.archivo}`,
        });
      }
      fichas.push({ archivo, ficha: parsed.value });
    }
  }
  return { value: fichas, problemas };
}

export type Rehearsal = { ensayo: Ensayo; fichas: FichaArchivo[] };

/** Loads and validates ensayo.yaml and every ficha, or fails listing every problem. */
export async function loadRehearsal(root: string): Promise<Rehearsal> {
  const ensayo = await loadEnsayoFile(root);
  const fichas = await loadFichaFiles(root);
  const problemas = [...ensayo.problemas, ...fichas.problemas];
  if (ensayo.value === null || fichas.value === null || problemas.length > 0) {
    throw new UsageError(problemas.map(formatProblem));
  }
  return { ensayo: ensayo.value, fichas: fichas.value };
}

export async function loadEnsayo(root: string): Promise<Ensayo> {
  const ensayo = await loadEnsayoFile(root);
  if (ensayo.value === null) throw new UsageError(ensayo.problemas.map(formatProblem));
  return ensayo.value;
}

/** SHA-256 of every sealable file present now. */
export async function currentManifest(root: string): Promise<Manifest> {
  const names = ["ensayo.yaml", ...(await fichaFiles(root)), ...OPTIONAL_SEALED];
  const out: Manifest = {};
  for (const name of names) {
    const raw = await readInside(root, name);
    if (raw !== null) out[name] = sha256(raw);
  }
  return out;
}
