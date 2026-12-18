import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { estadoRepo } from "../src/git.js";
import { cleanTemp, json, paperfolk, tempDir } from "./helpers.js";

afterAll(cleanTemp);

// Phase 3 on the compiled binary: validation before sealing, a product in
// two repositories, readable diffs, state-changing promises, and coverage
// of two rehearsals (one with a failure, one clean) against mapa.yaml.

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const READER = `#!/usr/bin/env node
const tag = process.argv[2];
const wines = [
  { id: 324141, name: "Alcorta Crianza", soldout: false, price: 12 },
  { id: 324143, name: "Viña Otano Joven", soldout: false, price: 9 },
];
if (tag !== "S_0") {
  wines[0].soldout = true;
  wines.splice(1, 1);
  wines.push({ id: 324150, name: "Nuevo Rioja", soldout: false, price: 15 });
}
process.stdout.write(JSON.stringify({ captured_at: new Date().toISOString(), wines }));
`;

const FICHA = `version: 1
id: F1
cliente: Vinoteca del Puerto
perfil: Precargada · 2 vinos
punto_de_partida: Carta de vinos publicada.
roles:
  - rol: sumiller
    dispositivo: escritorio
promesas:
  - id: F1.agotar
    texto: Marca un vino agotado y la carta lo refleja.
    critica: true
    muta_estado: true
    capacidad: carta.agotar
  - id: F1.alta
    texto: Da de alta un vino nuevo con su precio.
    critica: true
    muta_estado: true
    capacidad: carta.alta
  - id: F1.qr
    texto: Comparte la carta por QR.
    critica: true
    capacidad: carta.qr
dia_1:
  - "Se ha acabado el Alcorta y llega un Rioja nuevo: deja la carta al día."
`;

const MAPA = `version: 1
producto: Winerim
capacidades:
  - { id: carta.agotar, dominio: Carta, titulo: Agotar un vino, critica: true, ensayable: true }
  - { id: carta.alta, dominio: Carta, titulo: Alta de un vino, critica: true, ensayable: true }
  - { id: carta.qr, dominio: Carta, titulo: Carta por QR, critica: true, ensayable: true }
  - { id: carta.export, dominio: Carta, titulo: Exportar la carta, critica: false, ensayable: true }
  - id: sala.avisos
    dominio: Sala
    titulo: Avisos por WhatsApp
    critica: false
    ensayable: false
    motivo_no_ensayable: Sin canal de WhatsApp en la demo.
`;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

/** A product in two checkouts: backend (an export, not git) and web (git). */
function product(base: string): string {
  mkdirSync(join(base, "backend/src"), { recursive: true });
  writeFileSync(join(base, "backend/src/wines.php"), "<?php\n// price is required\n");
  mkdirSync(join(base, "web/src"), { recursive: true });
  writeFileSync(join(base, "web/src/qr.ts"), "export const qr = 1;\n");
  git(join(base, "web"), "init", "-q");
  git(join(base, "web"), "add", ".");
  git(join(base, "web"), "commit", "-qm", "web");
  return git(join(base, "web"), "rev-parse", "--short", "HEAD");
}

function ensayo(sha: string): string {
  return `version: 1
producto:
  nombre: Winerim
  revision: web@${sha}
  repos:
    backend: ../backend
    web: ../web
zona_horaria: Europe/Madrid
snapshot:
  command: ["./snapshot.sh"]
  read_only: true
  read_only_how: Lee un JSON fijo; no escribe nada.
  label_field: name
`;
}

const shot = { tipo: "captura", ruta: "capturas/F1/carta.png" };
const qr = {
  id: "F1.qr",
  estado: "verificada",
  evidencias: [shot, { tipo: "codigo", ref: "web/src/qr.ts:1" }],
};
const agotar = {
  id: "F1.agotar",
  estado: "verificada",
  evidencias: [shot, { tipo: "diff", de: "S_0", a: "S_1", cambio: "wines[id=324141].soldout" }],
};

function acta(alta: Record<string, unknown>, hallazgos: unknown[] = []): string {
  return JSON.stringify({
    version: 1,
    fichas: [
      { id: "F1", resumen: "Carta de vinos.", promesas: [agotar, { id: "F1.alta", ...alta }, qr] },
    ],
    hallazgos,
  });
}

const FAILED = {
  estado: "fallida",
  bloqueo: "producto",
  evidencias: [shot, { tipo: "codigo", ref: "backend/src/wines.php:2" }],
};
const FINDING = {
  id: "H1",
  titulo: "Un vino nuevo sin precio queda oculto",
  ficha: "F1",
  promesa: "F1.alta",
  area: "producto",
  gravedad: "bloqueante",
  evidencias: [shot],
};

/** A rehearsal folder from `init`, sealed and with S_0 → S_1 taken. */
function rehearse(work: string, name: string, sha: string, keepBets: boolean): string {
  expect(paperfolk(work, "init", "--out", name).code).toBe(0);
  const dir = join(work, name);
  writeFileSync(join(dir, "ensayo.yaml"), ensayo(sha));
  writeFileSync(join(dir, "fichas/ficha-1.yaml"), FICHA);
  writeFileSync(join(dir, "snapshot.sh"), READER, { mode: 0o755 });
  if (!keepBets) rmSync(join(dir, "apuestas.md"));
  mkdirSync(join(dir, "capturas/F1"), { recursive: true });
  writeFileSync(join(dir, "capturas/F1/carta.png"), PNG);
  return dir;
}

const work = tempDir();
const sha = product(work);
const dir = rehearse(work, "lanzamiento", sha, true);

describe("phase 3 · one rehearsal on the compiled binary", () => {
  it("validates before sealing without writing seal.json, and warns about template bets", () => {
    const ficha = join(dir, "fichas/ficha-1.yaml");
    writeFileSync(ficha, FICHA.replace("dispositivo: escritorio", "dispositivo: tablet"));
    const bad = paperfolk(dir, "seal", "--dry-run");
    expect(bad.code).toBe(2);
    expect(bad.stderr).toContain("roles[0].dispositivo");
    expect(bad.stderr).toContain('"escritorio"|"tableta"|"móvil"');
    writeFileSync(ficha, FICHA);
    const dry = paperfolk(dir, "seal", "--dry-run");
    expect(dry.code).toBe(0);
    expect(dry.stdout).toContain(
      "Válido · 1 ficha(s) y ensayo.yaml sin errores. No se ha escrito seal.json.",
    );
    expect(dry.stderr).toContain("aviso: apuestas.md conserva");
    expect(dry.stderr).toContain("aviso: producto.repos.backend: no es un checkout git");
    expect(existsSync(join(dir, "seal.json"))).toBe(false);
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "seal", "--dry-run").stdout).toContain("sigue valiendo");
  });

  it("prints readable diffs with label_field", () => {
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    const text = readFileSync(join(dir, "snapshots/diff-S_0-S_1.txt"), "utf8");
    expect(text).toContain("~ wines[id=324141] (Alcorta Crianza).soldout: false → true\n");
    expect(text).toContain("- wines[id=324143] (Viña Otano Joven)\n");
    expect(text).toContain("+ wines[id=324150] (Nuevo Rioja)\n");
  });

  it("refuses a state change verified by screenshots alone, and a cambio not in the diff", () => {
    writeFileSync(join(dir, "acta.json"), acta({ estado: "verificada", evidencias: [shot] }));
    expect(paperfolk(dir, "check").stderr).toContain(
      "muta el estado (muta_estado: true) y nada prueba el cambio",
    );
    const wrong = { tipo: "diff", de: "S_0", a: "S_1", cambio: "wines[id=999]" };
    writeFileSync(join(dir, "acta.json"), acta({ estado: "verificada", evidencias: [wrong] }));
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      "no tiene ningún cambio en «wines[id=999]»: cambia «wines[id=324141].soldout»",
    );
  });

  it("resolves code in two repos and flags a dirty checkout in the acta", () => {
    writeFileSync(join(dir, "acta.json"), acta(FAILED, [FINDING]));
    expect(paperfolk(dir, "check").code).toBe(1);
    writeFileSync(join(work, "web/src/qr.ts"), "export const qr = 2;\n");
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(1);
    expect(check.stdout).toContain(
      "  bloquea: «Da de alta un vino nuevo con su precio.» (F1.alta) falló",
    );
    expect(check.stderr).toContain(
      "aviso: producto.repos.web tiene 1 archivo con cambios sin commit",
    );
    expect(check.stderr).not.toContain("producto.repos.web está en");
    expect(paperfolk(dir, "report").code).toBe(0);
    const page = readFileSync(join(dir, "acta.html"), "utf8");
    expect(page).toContain("Qué arreglar primero");
    expect(page).toContain("Un vino nuevo sin precio queda oculto");
    expect(page).toContain("producto.repos.web tiene 1 archivo con cambios sin commit");
  });
});

describe("phase 3 · coverage of two rehearsals", () => {
  it("adds a failed and a clean rehearsal up against mapa.yaml", () => {
    const clean = rehearse(work, "feature", sha, false);
    expect(paperfolk(clean, "seal").stderr).not.toContain("apuestas.md");
    expect(paperfolk(clean, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(clean, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    const alta = { tipo: "diff", de: "S_0", a: "S_1", cambio: "wines[id=324150]" };
    writeFileSync(join(clean, "acta.json"), acta({ estado: "verificada", evidencias: [alta] }));
    expect(paperfolk(clean, "check").code).toBe(0);
    writeFileSync(join(work, "mapa.yaml"), MAPA);

    const run = paperfolk(work, "coverage", "--map", "mapa.yaml", "--runs", "lanzamiento,feature");
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("Winerim · 2 ensayo(s) · 5 capacidades (4 ensayables)");
    expect(run.stdout).toContain("cubiertas:   75 % (3)");
    expect(run.stdout).toContain("verificadas: 50 % (2)");
    expect(run.stdout).toContain("fallidas:    25 % (1)");
    expect(run.stdout).toContain("sin ensayar · carta.export · Exportar la carta");
    expect(run.stderr).toContain("carta.alta: unos ensayos la verifican y otros la ven fallar");
    const page = readFileSync(join(work, "mapa.html"), "utf8");
    expect(page).toContain("Cubierto el 75 % del producto; verificado el 50 %");
    expect(page).toContain('<a href="lanzamiento/acta.html">lanzamiento</a>');
    expect(page).not.toMatch(/<script|https?:\/\//);

    const out = paperfolk(
      work,
      "coverage",
      "--map",
      "mapa.yaml",
      "--runs",
      "feature",
      "--json",
      "--out",
      "solo.html",
    );
    expect(json(out)).toMatchObject({
      ok: true,
      resumen: { pct_cubiertas: 75, pct_verificadas: 75 },
    });
    expect(existsSync(join(work, "solo.html"))).toBe(true);
  });

  it("refuses unknown capabilities, invalid rehearsals and repeated runs", () => {
    writeFileSync(join(work, "mapa.yaml"), MAPA.replace(/ {2}- \{ id: carta\.qr.*\n/, ""));
    const unknown = paperfolk(work, "coverage", "--map", "mapa.yaml", "--runs", "feature");
    expect(unknown.code).toBe(2);
    expect(unknown.stderr).toContain(
      "feature → F1 → F1.qr: cita la capacidad «carta.qr», que no existe en mapa.yaml",
    );
    writeFileSync(join(work, "mapa.yaml"), MAPA);
    rmSync(join(dir, "acta.json"));
    const invalid = paperfolk(work, "coverage", "--map", "mapa.yaml", "--runs", "lanzamiento");
    expect(invalid.code).toBe(2);
    expect(invalid.stderr).toContain("lanzamiento: acta inválida");
    const twice = paperfolk(work, "coverage", "--map", "mapa.yaml", "--runs", "feature,./feature");
    expect(twice.stderr).toContain("es el mismo ensayo que feature");
    expect(paperfolk(work, "coverage", "--runs", "feature").code).toBe(2);
    expect(paperfolk(work, "coverage", "--map", "nope.yaml", "--runs", "feature").stderr).toContain(
      "nope.yaml: no existe",
    );
  });

  it("ships a mapa.yaml template with init --map that validates", () => {
    expect(paperfolk(work, "init", "--out", "campana", "--map").code).toBe(0);
    const tpl = paperfolk(work, "coverage", "--map", "campana/mapa.yaml", "--runs", "feature");
    expect(tpl.code).toBe(2);
    expect(tpl.stderr).toContain("cita la capacidad «carta.agotar», que no existe en mapa.yaml");
  });
});

describe("checkout state (src/git.ts)", () => {
  it("treats a monorepo package as git and an export inside a repo as not git", () => {
    const base = tempDir();
    mkdirSync(join(base, "mono/packages/api"), { recursive: true });
    writeFileSync(join(base, "mono/packages/api/a.ts"), "a\n");
    writeFileSync(join(base, "mono/root.ts"), "r\n");
    git(join(base, "mono"), "init", "-q");
    git(join(base, "mono"), "add", ".");
    git(join(base, "mono"), "commit", "-qm", "mono");
    const head = git(join(base, "mono"), "rev-parse", "HEAD");
    writeFileSync(join(base, "mono/root.ts"), "changed outside the package\n");
    expect(estadoRepo(join(base, "mono/packages/api"))).toEqual({ git: true, head, sucios: 0 });
    writeFileSync(join(base, "mono/packages/api/a.ts"), "b\n");
    expect(estadoRepo(join(base, "mono/packages/api"))).toEqual({ git: true, head, sucios: 1 });
    expect(estadoRepo(join(base, "mono"))).toEqual({ git: true, head, sucios: 2 });
    mkdirSync(join(base, "mono/export"));
    writeFileSync(join(base, "mono/export/x.ts"), "x\n");
    expect(estadoRepo(join(base, "mono/export"))).toEqual({ git: false });
    expect(estadoRepo(join(base, "nope"))).toEqual({ git: false });
  });
});
