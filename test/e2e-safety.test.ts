import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanTemp, fixture, paperfolk, ROOT, tempDir } from "./helpers.js";

afterAll(cleanTemp);

function withReader(script: string, extra = ""): string {
  const dir = fixture("biterim");
  writeFileSync(join(dir, "lector.mjs"), script);
  if (extra !== "") {
    const path = join(dir, "ensayo.yaml");
    writeFileSync(path, readFileSync(path, "utf8").replace("timeout_seconds: 20", extra));
  }
  expect(paperfolk(dir, "seal").code).toBe(0);
  return dir;
}

describe("CLI contract", () => {
  it("prints usage and rejects unknown commands, options and arguments with exit 2", () => {
    const cwd = tempDir();
    expect(paperfolk(cwd, "--help")).toMatchObject({ code: 0 });
    const version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
    expect(paperfolk(cwd, "--version").stdout.trim()).toMatch(
      new RegExp(`^${version.replaceAll(".", "\\.")} \\([0-9a-f]{7,}`),
    );
    expect(paperfolk(cwd, "-v").stdout).toBe(paperfolk(cwd, "--version").stdout);
    expect(paperfolk(cwd).code).toBe(2);
    expect(paperfolk(cwd, "run").stderr).toContain("comando desconocido: run");
    expect(paperfolk(cwd, "check", "--nope").code).toBe(2);
    expect(paperfolk(cwd, "seal", "extra").stderr).toContain("se esperaba ningún argumento suelto");
    expect(paperfolk(cwd, "snapshot").stderr).toContain("se esperaba una etiqueta <tag>");
  });

  it("explains a missing rehearsal instead of crashing", () => {
    const check = paperfolk(tempDir(), "check");
    expect(check.code).toBe(2);
    expect(check.stderr).toContain("ensayo.yaml: no existe: crea la carpeta con paperfolk init");
  });
});

describe("init safety", () => {
  it("never writes into a non-empty folder without --force, and then only its templates", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "mio.txt"), "no tocar");
    const refused = paperfolk(dir, "init", "--out", ".");
    expect(refused.code).toBe(2);
    expect(refused.stderr).toContain("ya contiene 1 archivo(s); no se ha escrito nada");

    const target = join(tempDir(), "fuera.yaml");
    writeFileSync(target, "original");
    symlinkSync(target, join(dir, "ensayo.yaml"));
    expect(paperfolk(dir, "init", "--out", ".", "--force").code).toBe(0);
    expect(readFileSync(target, "utf8")).toBe("original");
    expect(readFileSync(join(dir, "ensayo.yaml"), "utf8")).toContain("version: 1");
    expect(readFileSync(join(dir, "mio.txt"), "utf8")).toBe("no tocar");
  });

  it("refuses to write through a symlinked folder", () => {
    const real = tempDir();
    const dir = tempDir();
    symlinkSync(real, join(dir, "enlace"));
    expect(paperfolk(dir, "init", "--out", "enlace").stderr).toContain(
      "enlace es un enlace simbólico",
    );
    mkdirSync(join(dir, "kit"));
    symlinkSync(real, join(dir, "kit", "fichas"));
    expect(paperfolk(dir, "init", "--out", "kit", "--force").stderr).toContain(
      "kit/fichas es un enlace simbólico",
    );
  });
});

describe("seal validation", () => {
  it("lists every problem of ensayo.yaml and every ficha at once", () => {
    const dir = fixture("biterim");
    writeFileSync(join(dir, "fichas/ficha-2.yaml"), "version: 1\nid: F1\ncliente: x\n");
    writeFileSync(join(dir, "fichas/ficha-4.yaml"), "a: [\n");
    const ensayo = join(dir, "ensayo.yaml");
    writeFileSync(
      ensayo,
      readFileSync(ensayo, "utf8").replace("read_only: true", "read_only: false"),
    );
    const seal = paperfolk(dir, "seal");
    expect(seal.code).toBe(2);
    expect(seal.stderr).toContain(
      "ensayo.yaml → snapshot.read_only: la lectura de estado tiene que ser de solo lectura",
    );
    expect(seal.stderr).toContain("fichas/ficha-2.yaml → perfil");
    expect(seal.stderr).toContain("fichas/ficha-4.yaml: no se puede leer");
  });

  it("rejects duplicated ficha ids and symlinked fichas", () => {
    const dir = fixture("biterim");
    writeFileSync(join(dir, "fichas/ficha-9.yaml"), readFileSync(join(dir, "fichas/ficha-1.yaml")));
    expect(paperfolk(dir, "seal").stderr).toContain(
      "fichas/ficha-9.yaml: repite el id F1 de fichas/ficha-1.yaml",
    );
    const other = fixture("biterim");
    const outside = join(tempDir(), "f.yaml");
    writeFileSync(outside, readFileSync(join(other, "fichas/ficha-1.yaml")));
    symlinkSync(outside, join(other, "fichas/ficha-0.yaml"));
    expect(paperfolk(other, "seal").stderr).toContain("fichas/ficha-0.yaml es un enlace simbólico");
  });
});

describe("snapshot reader", () => {
  it("rejects unsafe tags and existing snapshots", () => {
    const dir = fixture("biterim");
    expect(paperfolk(dir, "snapshot", "../S_0").stderr).toContain("etiqueta como S_0");
    expect(paperfolk(dir, "snapshot", "S-1").stderr).toContain("(sin «-»)");
    expect(paperfolk(dir, "snapshot", "S_0", "--diff", "S_0").code).toBe(2);
    expect(paperfolk(dir, "snapshot", "S_0").stderr).toContain(
      "no hay seal.json: sella las fichas",
    );
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").stderr).toContain("ya existe; usa otra etiqueta");
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_9").stderr).toContain(
      "no existe snapshots/S_9.json",
    );
  });

  it("fails clearly when the reader fails, prints nothing or prints invalid JSON", () => {
    const failing = withReader('console.error("psql: conexión rechazada"); process.exit(3);\n');
    const failed = paperfolk(failing, "snapshot", "S_0");
    expect(failed.code).toBe(2);
    expect(failed.stderr).toContain("la lectura terminó con código 3");
    expect(failed.stderr).toContain("psql: conexión rechazada");
    expect(paperfolk(withReader(""), "snapshot", "S_0").stderr).toContain(
      "la lectura no devolvió nada",
    );
    expect(
      paperfolk(withReader('process.stdout.write("{no");\n'), "snapshot", "S_0").stderr,
    ).toContain("no devolvió JSON válido");
  });

  it("kills a reader that exceeds its timeout", () => {
    const slow = withReader("setTimeout(() => {}, 60_000);\n", "timeout_seconds: 1");
    const started = Date.now();
    const run = paperfolk(slow, "snapshot", "S_0");
    expect(run.code).toBe(2);
    expect(run.stderr).toContain("la lectura superó 1 s y se ha cortado");
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it("explains a reader program that does not exist", () => {
    const dir = fixture("biterim");
    const path = join(dir, "ensayo.yaml");
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace('["node", "lector.mjs"]', '["./no-existe.sh"]'),
    );
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").stderr).toContain(
      "no se puede ejecutar ./no-existe.sh (ENOENT)",
    );
  });

  it("stores text snapshots and diffs them by line", () => {
    const dir = withReader(
      'const n = process.argv[2] === "S_0" ? 2 : 3;\nprocess.stdout.write("mesas: " + n + "\\nplanos: 1\\n");\n',
    );
    const path = join(dir, "ensayo.yaml");
    writeFileSync(path, readFileSync(path, "utf8").replace("format: json", "format: text"));
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    const diff = paperfolk(dir, "snapshot", "S_1", "--diff", "S_0");
    expect(diff.stdout).toContain("1 altas · 1 bajas · 0 cambios");
    expect(readFileSync(join(dir, "snapshots/diff-S_0-S_1.txt"), "utf8")).toContain(
      '- línea 1 = "mesas: 2"',
    );
  });
});

describe("evidence the judge does not take on trust", () => {
  it("refuses a product repo inside the rehearsal and a fake image", () => {
    const dir = fixture("biterim");
    const path = join(dir, "ensayo.yaml");
    const original = readFileSync(path, "utf8");
    writeFileSync(path, original.replace("repo: ../biterim-repo", "repo: ."));
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "check").stderr).toContain(
      "producto.repo (.): no puede ser la carpeta del ensayo",
    );
    const json = paperfolk(dir, "check", "--json");
    expect(json.code).toBe(2);
    expect(JSON.parse(json.stdout)).toMatchObject({ ok: false, exit: 2 });
    writeFileSync(path, original);
    expect(paperfolk(dir, "seal", "--force").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1", "--diff", "S_0").code).toBe(0);
    writeFileSync(join(dir, "capturas/F2/05-equipo.png"), "not an image");
    expect(paperfolk(dir, "check").stderr).toContain(
      "capturas/F2/05-equipo.png no existe o no es una imagen",
    );
  });

  it("recomputes a missing diff between two existing snapshots", () => {
    const dir = fixture("biterim");
    expect(paperfolk(dir, "seal").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_0").code).toBe(0);
    expect(paperfolk(dir, "snapshot", "S_1").code).toBe(0);
    expect(paperfolk(dir, "check").stderr).toContain(
      "falta snapshots/diff-S_0-S_1.txt: ejecuta paperfolk snapshot S_1 --diff S_0",
    );
    const again = paperfolk(dir, "snapshot", "S_1", "--diff", "S_0");
    expect(again.stdout).toContain("snapshots/S_1.json ya existía: solo se recalcula el diff");
    expect(paperfolk(dir, "snapshot", "S_0", "--diff", "S_1").stderr).toContain(
      "S_1 no es anterior a S_0",
    );
    expect(paperfolk(dir, "check").stderr).toContain("veredicto_redactado");
    expect(paperfolk(dir, "report", "--out", "acta.json").stderr).toContain(
      "--out tiene que ser un archivo .html",
    );
  });
});
