import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { checkActa } from "../src/core/check.js";
import { EnsayoSchema, FichaSchema } from "../src/core/schemas.js";
import { ROOT } from "./helpers.js";

const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

// The documentation is part of the contract: the kit validates as shipped and
// the acta.json example in SKILL.md passes the judge against the kit's ficha.
describe("kit and SKILL.md", () => {
  const ensayo = EnsayoSchema.parse(parse(read("templates/ensayo.yaml")));
  const ficha = FichaSchema.parse(parse(read("templates/fichas/ficha-1.yaml")));

  it("ships templates that validate", () => {
    expect(ensayo.snapshot.read_only).toBe(true);
    expect(ficha.promesas.map((p) => p.id)).toEqual([
      "F1.reserva-grupo",
      "F1.alergias",
      "F1.sentar-movil",
      "F1.avisos",
    ]);
  });

  it("documents an acta.json that the judge accepts", () => {
    const block = /### `acta\.json`\s+```json\n([\s\S]*?)```/.exec(read("SKILL.md"))?.[1];
    expect(block).toBeDefined();
    const result = checkActa({
      ensayo,
      fichas: [{ archivo: "fichas/ficha-1.yaml", ficha }],
      seal: { paperfolk_seal: 1, sealed_at: "2026-12-18T08:00:00.000Z", files: {} },
      manifest: {},
      acta: JSON.parse(String(block)),
      probe: {
        image: () => true,
        codeLines: () => 500,
        snapshots: ["S_0", "S_1", "S_1b", "S_2"].map((tag, index) => ({
          tag,
          taken_at: `2026-12-18T08:3${index}:00.000Z`,
          after_intervention: tag === "S_1b",
          reader_sha256: {},
          data: { cuentas: [{ id: "taberna-del-puerto", reservas: index }] },
        })),
        diffFile: () => true,
      },
    });
    expect(result.ok ? result.fichas[0]?.calculo.veredicto : result.problemas).toBe("no_entregar");
  });

  it("is copied by init and lists the five commands in the README", () => {
    const readme = read("README.md");
    for (const command of ["init", "seal", "snapshot", "check", "report"]) {
      expect(readme).toContain(`paperfolk ${command}`);
    }
  });
});
