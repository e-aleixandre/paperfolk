import { describe, expect, it } from "vitest";
import {
  avisoApuestas,
  avisosRepo,
  commitsDe,
  marcadoresPendientes,
} from "../../src/core/integridad.js";

describe("apuestas.md", () => {
  it("is optional, and a filled one says nothing", () => {
    expect(avisoApuestas(null)).toBe(null);
    expect(avisoApuestas("# Apuestas\n1. La exportación fallará.\n")).toBe(null);
  });

  it("warns when the template markers are still there", () => {
    const text = "Responsable: <nombre> · <AAAA-MM-DD HH:MM>\n1. <promesa> — <por qué>\n<nombre>";
    expect(marcadoresPendientes(text)).toEqual([
      "<nombre>",
      "<AAAA-MM-DD HH:MM>",
      "<promesa>",
      "<por qué>",
    ]);
    expect(avisoApuestas(text)).toBe(
      "apuestas.md conserva 4 marcadores de plantilla (<nombre>, <AAAA-MM-DD HH:MM>, <promesa>): rellénalo o bórralo antes de sellar; sin apuestas el acta no puede contrastarlas",
    );
    expect(avisoApuestas("<x>")).toContain("conserva 1 marcador de plantilla (<x>)");
    expect(marcadoresPendientes("Ver <https://a.b> y <mailto:x@y> <!-- nota --> </b>")).toEqual([]);
  });
});

describe("product checkouts", () => {
  const head = "3f2a9c1d00000000000000000000000000000000";

  it("reads every commit named in the revision", () => {
    expect(commitsDe("backend@AB12CD3 web@ef45678 main")).toEqual(["ab12cd3", "ef45678"]);
    expect(commitsDe("main")).toEqual([]);
  });

  it("says nothing for a clean checkout at the rehearsed commit", () => {
    expect(avisosRepo("producto.repo", "main@3f2a9c1", { git: true, head, sucios: 0 })).toEqual([]);
  });

  it("warns about another commit, uncommitted files, an export or a revision without commit", () => {
    expect(avisosRepo("web", "main@1234567", { git: true, head, sucios: 2 })).toEqual([
      "web está en 3f2a9c1, no en la revisión ensayada (main@1234567): las líneas citadas pueden no ser las que corren",
      "web tiene 2 archivos con cambios sin commit: las líneas citadas pueden no ser las de main@1234567",
    ]);
    expect(avisosRepo("web", "main", { git: true, head, sucios: 1 })).toEqual([
      "producto.revision («main») no nombra ningún commit: no se puede comprobar que web (en 3f2a9c1) es lo ensayado",
      "web tiene 1 archivo con cambios sin commit: las líneas citadas pueden no ser las de main",
    ]);
    expect(avisosRepo("web", "main@1", { git: false })).toEqual([
      "web: no es un checkout git (¿una exportación con git archive?); no se puede comprobar que su código es el de main@1",
    ]);
    expect(avisosRepo("web", "main@1", { git: false, sinBinario: true })).toEqual([
      "web: git no está instalado; no se puede comprobar que su código es el de main@1",
    ]);
  });
});
