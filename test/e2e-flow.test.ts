import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanTemp, dropWrittenVerdicts, fixture, json, paperfolk, tempDir } from "./helpers.js";

afterAll(cleanTemp);

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

// A read-only reader for the init kit: prints a JSON state that depends on
// the tag, as a real `psql … READ ONLY` script would.
const READER = `#!/usr/bin/env node
const tag = process.argv[2];
const reservas = [{ id: 31, estado: "booked", personas: 4 }];
if (tag !== "S_0") reservas.push({ id: 32, estado: "booked", personas: 10 });
process.stdout.write(JSON.stringify({ captured_at: new Date().toISOString(), cuentas: [{ id: "taberna-del-puerto", reservas }] }));
`;

const ACTA_FOR_KIT = {
  version: 1,
  fichas: [
    {
      id: "F1",
      resumen:
        "Todo lo crítico funciona; el grupo de 10 necesitó el teléfono en la página pública.",
      promesas: [
        {
          id: "F1.reserva-grupo",
          estado: "tras_intervencion",
          intervencion: {
            tipo: "configuracion_entrega",
            descripcion: "Rellenar el teléfono del local.",
          },
          evidencias: [
            { tipo: "captura", ruta: "capturas/F1/grupo.png" },
            {
              tipo: "diff",
              de: "S_0",
              a: "S_1",
              cambio: "cuentas[id=taberna-del-puerto].reservas",
            },
          ],
        },
        {
          id: "F1.alergias",
          estado: "verificada",
          evidencias: [{ tipo: "snapshot", tag: "S_1", campo: "cuentas" }],
        },
        {
          id: "F1.sentar-movil",
          estado: "verificada",
          evidencias: [{ tipo: "captura", ruta: "capturas/F1/grupo.png" }],
        },
        { id: "F1.avisos", estado: "no_ensayada", motivo: "Sin canal de mensajería en local." },
      ],
      veredicto_redactado: "entregar_con_ayuda",
    },
  ],
};

describe("init → seal → snapshot --diff → check → report on the compiled binary", () => {
  it("runs the five commands end to end from an empty folder", () => {
    const work = tempDir();
    const init = paperfolk(work, "init");
    expect(init.code).toBe(0);
    const dir = join(work, "paperfolk-rehearsal");
    for (const file of [
      "ensayo.yaml",
      "fichas/ficha-1.yaml",
      "snapshot.example.sh",
      "apuestas.md",
      "SKILL.md",
    ]) {
      expect(existsSync(join(dir, file)), file).toBe(true);
    }
    expect(readFileSync(join(dir, "SKILL.md"), "utf8")).toContain("Fase 4 · Triaje escéptico");

    writeFileSync(join(dir, "snapshot.sh"), READER, { mode: 0o755 });
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    const s1 = paperfolk(dir, "snapshot", "S_1", "--diff", "S_0");
    expect(s1.code).toBe(0);
    expect(s1.stdout).toContain("1 altas · 0 bajas · 0 cambios");
    expect(readFileSync(join(dir, "snapshots/diff-S_0-S_1.txt"), "utf8")).toContain(
      '+ cuentas[id=taberna-del-puerto].reservas[id=32] = {"estado":"booked","id":32,"personas":10}',
    );

    writeFileSync(join(dir, "acta.json"), JSON.stringify(ACTA_FOR_KIT));
    expect(paperfolk(dir, "check").stderr).toContain(
      "la captura capturas/F1/grupo.png no existe o no es una imagen",
    );
    mkdirSync(join(dir, "capturas/F1"), { recursive: true });
    writeFileSync(join(dir, "capturas/F1/grupo.png"), PNG);

    const check = paperfolk(dir, "check");
    expect(check.code).toBe(0);
    expect(check.stdout).toContain("F1 · Taberna del Puerto: entregar_con_ayuda");
    expect(json(paperfolk(dir, "check", "--json"))).toMatchObject({
      ok: true,
      exit: 0,
      fichas: [
        {
          id: "F1",
          veredicto: "entregar_con_ayuda",
          condiciones: ["Rellenar el teléfono del local."],
        },
      ],
    });

    const report = paperfolk(dir, "report");
    expect(report.code).toBe(0);
    const page = readFileSync(join(dir, "acta.html"), "utf8");
    expect(page).toContain("Se puede entregar 1 cliente; 1 necesita ayuda en la entrega");
    expect(page).toContain('href="capturas/F1/grupo.png"');

    const out = join(work, "publicado", "acta.html");
    mkdirSync(join(work, "publicado"));
    expect(
      paperfolk(work, "report", "--dir", "paperfolk-rehearsal", "--out", "publicado/acta.html")
        .code,
    ).toBe(0);
    expect(readFileSync(out, "utf8")).toContain(
      'href="../paperfolk-rehearsal/capturas/F1/grupo.png"',
    );
  });
});

describe("TableRim fixture: rescue, delivery setup and the over-reaction", () => {
  const dir = fixture("tablerim");

  it("seals and takes S_0 → S_1 → S_1b (TRAS_INTERVENCION) → S_2", () => {
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    const rescue = paperfolk(dir, "snapshot", "S_1b", "--diff", "S_1", "--after-intervention");
    expect(rescue.stdout).toContain("snapshots/S_1b.json · TRAS_INTERVENCION");
    const meta = JSON.parse(readFileSync(join(dir, "snapshots/S_1b.json"), "utf8"));
    expect(meta).toMatchObject({
      tag: "S_1b",
      after_intervention: true,
      marker: "TRAS_INTERVENCION",
    });
    expect(
      JSON.parse(readFileSync(join(dir, "snapshots/diff-S_1-S_1b.json"), "utf8"))
        .after_intervention,
    ).toBe(true);
    expect(paperfolk(dir, "snapshot", "S_2", "--diff", "S_1b").code).toBe(0);
  });

  it("rejects the written «no entregar» for F3 with the exact reason", () => {
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      "fichas[F3].veredicto_redactado: dice «no_entregar» pero las reglas dan «entregar_con_ayuda»: Rellenar el teléfono del local en Página pública antes de entregar",
    );
    expect(json(paperfolk(dir, "check", "--json"))).toMatchObject({ ok: false, exit: 2 });
    const report = paperfolk(dir, "report");
    expect(report.code).toBe(2);
    expect(report.stderr).toContain("no genera un acta inválida");
    expect(existsSync(join(dir, "acta.html"))).toBe(false);
  });

  it("computes no_entregar for the rescued F1 and entregar_con_ayuda for F3", () => {
    dropWrittenVerdicts(dir);
    const check = paperfolk(dir, "check", "--json");
    expect(check.code).toBe(1);
    expect(json(check)).toMatchObject({
      exit: 1,
      fichas: [
        { id: "F1", veredicto: "no_entregar" },
        { id: "F3", veredicto: "entregar_con_ayuda" },
      ],
    });
    expect(paperfolk(dir, "report").code).toBe(0);
    const page = readFileSync(join(dir, "acta.html"), "utf8");
    expect(page).toContain("1 de 2 clientes no se puede entregar todavía");
    expect(page).toContain("TRAS INTERVENCIÓN");
    expect(page).toContain("No ensayado");
  });

  it("detects a Brazo A edited after sealing, and a forced re-seal is traced", () => {
    writeFileSync(join(dir, "brazo-a.md"), "# Brazo A reescrito tras ver los resultados\n");
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain("brazo-a.md cambió después de sellar");
    expect(paperfolk(dir, "seal").code).toBe(2);
    const reseal = paperfolk(dir, "seal", "--force");
    expect(reseal.code).toBe(0);
    expect(reseal.stderr).toContain("se vuelve a sellar con S_0, S_1, S_1b, S_2 ya tomados");
    const again = paperfolk(dir, "check");
    expect(again.code).toBe(1);
    expect(again.stderr).toContain(
      "aviso: se volvió a sellar con S_0, S_1, S_1b, S_2 ya tomados: brazo-a.md cambió después de sellar",
    );
    expect(paperfolk(dir, "report").code).toBe(0);
    expect(readFileSync(join(dir, "acta.html"), "utf8")).toContain("Avisos de integridad");
  });

  it("turns F3 into sin_base_para_decidir when the messages promise is critical", () => {
    const ficha = join(dir, "fichas/ficha-3.yaml");
    writeFileSync(ficha, readFileSync(ficha, "utf8").replace("critica: false", "critica: true"));
    expect(paperfolk(dir, "seal", "--force").code).toBe(0);
    expect(json(paperfolk(dir, "check", "--json"))).toMatchObject({
      exit: 1,
      fichas: [{ veredicto: "no_entregar" }, { id: "F3", veredicto: "sin_base_para_decidir" }],
    });
  });
});

describe("BiteRim fixture: the soft verdict", () => {
  const dir = fixture("biterim");

  it("rejects «entregar con ayuda» for F3 while its central promise was never rehearsed", () => {
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      "fichas[F3].veredicto_redactado: dice «entregar_con_ayuda» pero las reglas dan «sin_base_para_decidir»",
    );
  });

  it("exits 3 with three different verdicts once the rules decide", () => {
    dropWrittenVerdicts(dir);
    const check = paperfolk(dir, "check", "--json");
    expect(check.code).toBe(3);
    expect(json(check)).toMatchObject({
      fichas: [
        { id: "F1", veredicto: "entregar_con_ayuda" },
        { id: "F2", veredicto: "entregar" },
        { id: "F3", veredicto: "sin_base_para_decidir" },
      ],
    });
    expect(paperfolk(dir, "report").code).toBe(0);
  });

  it("refuses a finding whose screenshot is a symlink out of the rehearsal", () => {
    const outside = join(tempDir(), "secreto.png");
    writeFileSync(outside, PNG);
    const shot = join(dir, "capturas/F3/17-carta-pendiente-publicar.png");
    rmSync(shot);
    symlinkSync(outside, shot);
    const check = paperfolk(dir, "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain(
      "la captura capturas/F3/17-carta-pendiente-publicar.png no existe",
    );
  });
});
