import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { formatProblem, parseWith } from "../core/issues.js";
import { type Seal, SealSchema, SnapshotTagSchema } from "../core/schemas.js";
import { describirDesvio, desvioDe, hayDesvio } from "../core/seal.js";
import { UsageError, writeAtomic } from "../fsx.js";
import { EXIT, type Io } from "../io.js";
import { currentManifest, loadJson, loadRehearsal } from "../load.js";

// paperfolk seal: fixes, before any customer opens a browser, what was sold
// (fichas), what the rehearsal is (ensayo.yaml), what the owner bet
// (apuestas.md) and what the code pass predicted (brazo-a.md). Re-sealing a
// changed set needs --force and keeps the previous seal in `history`.

export type SealArgs = { readonly dir: string; readonly force: boolean };

async function previousSeal(dir: string, force: boolean, io: Io): Promise<Seal | null> {
  const raw = await loadJson(dir, "seal.json");
  if (raw === null) return null;
  const parsed = parseWith(SealSchema, raw, "seal.json");
  if (parsed.ok) return parsed.value;
  if (force) {
    io.err("aviso: seal.json estaba dañado; se sustituye y su historial se pierde.");
    return null;
  }
  throw new UsageError([
    ...parsed.problemas.map(formatProblem),
    "seal.json está dañado; vuelve a sellar con --force si sabes por qué.",
  ]);
}

async function snapshotsTaken(dir: string): Promise<string[]> {
  try {
    const names = await readdir(join(dir, "snapshots"));
    return names
      .filter((name) => name.endsWith(".json") && !name.startsWith("diff-"))
      .map((name) => name.slice(0, -".json".length))
      .filter((tag) => SnapshotTagSchema.safeParse(tag).success)
      .sort();
  } catch {
    return [];
  }
}

export async function sealCommand(args: SealArgs, io: Io): Promise<number> {
  const { fichas } = await loadRehearsal(args.dir);
  const files = await currentManifest(args.dir);
  const previous = await previousSeal(args.dir, args.force, io);
  let history: Seal["history"] = [];
  if (previous !== null) {
    const desvio = desvioDe(previous.files, files);
    if (!hayDesvio(desvio)) {
      io.out(`Sin cambios: el sello del ${previous.sealed_at} sigue valiendo.`);
      return EXIT.ok;
    }
    if (!args.force) {
      throw new UsageError([
        ...describirDesvio(desvio),
        "Lo sellado ya no es lo que hay en disco. Si el cambio es legítimo,",
        "vuelve a sellar con --force: el sello anterior queda en seal.json → history.",
      ]);
    }
    const cambios = describirDesvio(desvio);
    const taken = await snapshotsTaken(args.dir);
    const { sealed_at, files: sealedFiles } = previous;
    history = [
      ...previous.history,
      { sealed_at, files: sealedFiles, cambios, snapshots_previos: taken },
    ];
    for (const line of cambios) io.err(`aviso: ${line}`);
    if (taken.length > 0) {
      io.err(`aviso: se vuelve a sellar con ${taken.join(", ")} ya tomados; el acta lo mostrará.`);
    }
  }
  const seal: Seal = { paperfolk_seal: 1, sealed_at: new Date().toISOString(), files, history };
  await writeAtomic(join(args.dir, "seal.json"), `${JSON.stringify(seal, null, 2)}\n`);
  io.out(`Sellado ${seal.sealed_at} · ${fichas.length} ficha(s) válidas:`);
  for (const [name, hash] of Object.entries(files)) io.out(`  ${hash.slice(0, 12)}  ${name}`);
  return EXIT.ok;
}
