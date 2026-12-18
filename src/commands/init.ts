import { chmod, mkdir, readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertPlainDir, codeOf, UsageError, writeAtomic } from "../fsx.js";
import { EXIT, type Io } from "../io.js";

// paperfolk init: the starting kit of a rehearsal. The templates are static
// files shipped with the package and copied as they are. A folder that holds
// anything is left untouched unless --force, and even then only the kit's
// own files are rewritten (atomically, so a symlink in their place is
// replaced, never followed).

const PACKAGE_ROOT = fileURLToPath(new URL("../../", import.meta.url));

type KitFile = { readonly to: string; readonly from: string; readonly mode?: number };

const KIT: ReadonlyArray<KitFile> = [
  { to: "ensayo.yaml", from: "templates/ensayo.yaml" },
  { to: "fichas/ficha-1.yaml", from: "templates/fichas/ficha-1.yaml" },
  { to: "snapshot.example.sh", from: "templates/snapshot.example.sh", mode: 0o755 },
  { to: "apuestas.md", from: "templates/apuestas.md" },
  { to: "SKILL.md", from: "SKILL.md" },
];

// Only for the product-wide scale: the capabilities several rehearsals cover.
const MAP: KitFile = { to: "mapa.yaml", from: "templates/mapa.yaml" };

export type InitArgs = { readonly out: string; readonly force: boolean; readonly map: boolean };

async function readKit(kit: ReadonlyArray<KitFile>): Promise<string[]> {
  try {
    return await Promise.all(kit.map((file) => readFile(join(PACKAGE_ROOT, file.from), "utf8")));
  } catch (error) {
    throw new UsageError([
      `faltan las plantillas del paquete (${codeOf(error)}); reinstala paperfolk`,
    ]);
  }
}

export async function initCommand(args: InitArgs, io: Io): Promise<number> {
  const dir = resolve(io.cwd, args.out);
  const shown = relative(io.cwd, dir) || ".";
  if (await assertPlainDir(dir, shown)) {
    const entries = await readdir(dir);
    if (entries.length > 0 && !args.force) {
      throw new UsageError([
        `${shown} ya contiene ${entries.length} archivo(s); no se ha escrito nada.`,
        "Elige otra carpeta con --out, o añade --force para reescribir solo las plantillas de Paperfolk.",
      ]);
    }
  }
  const kit = args.map ? [...KIT, MAP] : KIT;
  const texts = await readKit(kit);
  try {
    await mkdir(dir, { recursive: true });
    await assertPlainDir(join(dir, "fichas"), `${shown}/fichas`);
    await mkdir(join(dir, "fichas"), { recursive: true });
    for (const [index, file] of kit.entries()) {
      const path = join(dir, file.to);
      await writeAtomic(path, String(texts[index]), file.mode);
      if (file.mode !== undefined) await chmod(path, file.mode);
    }
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError([`no se puede escribir en ${shown} (${codeOf(error)})`]);
  }
  io.out(`Ensayo de Paperfolk creado en ${shown}:`);
  for (const file of kit) io.out(`  ${join(shown, file.to)}`);
  io.out("");
  io.out("Siguiente paso: pide a tu agente que lea");
  io.out(`  ${join(shown, "SKILL.md")}`);
  io.out("y siga sus fases. Cuando las fichas estén listas:");
  io.out(`  paperfolk seal --dry-run --dir ${shown}   (solo valida)`);
  io.out(`  paperfolk seal --dir ${shown}`);
  return EXIT.ok;
}
