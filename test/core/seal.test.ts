import { describe, expect, it } from "vitest";
import { describirDesvio, desvioDe, hayDesvio } from "../../src/core/seal.js";

const h = (c: string) => c.repeat(64);

describe("desvioDe", () => {
  it("lists changed, new and removed files in a stable order", () => {
    const desvio = desvioDe(
      { "fichas/b.yaml": h("1"), "ensayo.yaml": h("2"), "apuestas.md": h("3") },
      { "ensayo.yaml": h("9"), "fichas/b.yaml": h("1"), "brazo-a.md": h("4") },
    );
    expect(desvio).toEqual({
      cambiados: ["ensayo.yaml"],
      nuevos: ["brazo-a.md"],
      quitados: ["apuestas.md"],
    });
    expect(hayDesvio(desvio)).toBe(true);
    expect(describirDesvio(desvio)).toEqual([
      "ensayo.yaml cambió después de sellar",
      "brazo-a.md apareció después de sellar",
      "apuestas.md desapareció después de sellar",
    ]);
  });

  it("finds no drift when the hashes match", () => {
    const files = { "ensayo.yaml": h("a") };
    expect(hayDesvio(desvioDe(files, { ...files }))).toBe(false);
  });
});
