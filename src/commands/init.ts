import { chmod, mkdir, readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertPlainDir, codeOf, UsageError, writeAtomic } from "../fsx.js";
import { EXIT, type Io, shellArg } from "../io.js";

// paperfolk init: the starting kit of a rehearsal. The templates are static
// files shipped with the package and copied as they are. A folder that holds
// anything is left untouched unless --force, and even then only the kit's
// own files are rewritten (atomically, so a symlink in their place is
// replaced, never followed).

const PACKAGE_ROOT = fileURLToPath(new URL("../../", import.meta.url));

type KitFile = { readonly to: string; readonly from: string; readonly mode?: number };

const KIT: ReadonlyArray<KitFile> = [
  { to: "rehearsal.yaml", from: "templates/rehearsal.yaml" },
  { to: "sheets/sheet-1.yaml", from: "templates/sheets/sheet-1.yaml" },
  { to: "snapshot.example.sh", from: "templates/snapshot.example.sh", mode: 0o755 },
  { to: "bets.md", from: "templates/bets.md" },
  { to: "SKILL.md", from: "SKILL.md" },
];

// Only for the product-wide scale: the capabilities several rehearsals cover.
const MAP: KitFile = { to: "map.yaml", from: "templates/map.yaml" };

export type InitArgs = { readonly out: string; readonly force: boolean; readonly map: boolean };

async function readKit(kit: ReadonlyArray<KitFile>): Promise<string[]> {
  try {
    return await Promise.all(kit.map((file) => readFile(join(PACKAGE_ROOT, file.from), "utf8")));
  } catch (error) {
    throw new UsageError([
      `the package templates are missing (${codeOf(error)}); reinstall paperfolk`,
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
        `${shown} already contains ${entries.length} file(s); nothing was written.`,
        "Pick another folder with --out, or add --force to rewrite only Paperfolk's templates.",
      ]);
    }
  }
  const kit = args.map ? [...KIT, MAP] : KIT;
  const texts = await readKit(kit);
  try {
    await mkdir(dir, { recursive: true });
    await assertPlainDir(join(dir, "sheets"), `${shown}/sheets`);
    await mkdir(join(dir, "sheets"), { recursive: true });
    for (const [index, file] of kit.entries()) {
      const path = join(dir, file.to);
      await writeAtomic(path, String(texts[index]), file.mode);
      if (file.mode !== undefined) await chmod(path, file.mode);
    }
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError([`cannot write to ${shown} (${codeOf(error)})`]);
  }
  io.out(`Paperfolk rehearsal created in ${shown}:`);
  for (const file of kit) io.out(`  ${join(shown, file.to)}`);
  io.out("");
  io.out("Next: ask your agent to read");
  io.out(`  ${join(shown, "SKILL.md")}`);
  io.out("and follow its phases. To validate the kit without sealing:");
  const dirArg = `--dir=${shellArg(shown)}`;
  io.out(`  npx paperfolk seal --dry-run ${dirArg}`);
  io.out("When the sheets are ready, seal them:");
  io.out(`  npx paperfolk seal ${dirArg}`);
  return EXIT.ok;
}
