import type { CheckInput, EvidenceProbe, SnapshotInfo } from "../../src/core/check.js";
import { checkActa } from "../../src/core/check.js";
import type { Ensayo, Ficha } from "../../src/core/schemas.js";

// Shared, in-memory rehearsal for the judge's tests: one ficha, two
// snapshots, a sealed manifest and a probe that knows which files exist.

export const ensayo: Ensayo = {
  version: 1,
  producto: { nombre: "Comanda", revision: "main@1", repo: "repo" },
  zona_horaria: "Europe/Madrid",
  snapshot: {
    command: ["./snapshot.sh"],
    timeout_seconds: 60,
    format: "json",
    read_only: true,
    read_only_how: "usuario de solo lectura",
    ignore_fields: ["captured_at"],
  },
  desmontaje: [],
};

export const ficha: Ficha = {
  version: 1,
  id: "F1",
  cliente: "Taberna",
  perfil: "precargada",
  punto_de_partida: "carta lista",
  roles: [{ rol: "dueña", dispositivo: "escritorio" }],
  promesas: [
    { id: "F1.a", texto: "Reserva un grupo", critica: true },
    { id: "F1.b", texto: "Avisos", critica: false },
  ],
  dia_1: ["Reserva"],
  dia_2: [],
};

export const manifest = { "ensayo.yaml": "a".repeat(64), "fichas/f1.yaml": "b".repeat(64) };
export const seal = { paperfolk_seal: 1, sealed_at: "2026-12-18T08:00:00.000Z", files: manifest };

export const snap = (
  tag: string,
  data: unknown,
  extra: Partial<SnapshotInfo> = {},
): SnapshotInfo => ({
  tag,
  taken_at: "2026-12-18T08:10:00.000Z",
  after_intervention: false,
  reader_sha256: {},
  data,
  ...extra,
});

export const snapshots = [
  snap("S_0", { captured_at: "1", cuentas: [{ id: "t", mesas: [] }], resumen: { mesas: 0 } }),
  snap(
    "S_1",
    {
      captured_at: "2",
      cuentas: [{ id: "t", mesas: [{ id: 1 }] }],
      resumen: { mesas: 1 },
    },
    { taken_at: "2026-12-18T08:20:00.000Z" },
  ),
  snap("S_2", { cuentas: [] }, { taken_at: "2026-12-18T08:30:00.000Z" }),
];

export const probe: EvidenceProbe = {
  image: (ruta) => ruta === "capturas/ok.png",
  codeLines: (repo, ruta) => (repo === "repo" && ruta === "src/app.ts" ? 100 : null),
  snapshots,
  diffFile: (de, a) => de === "S_0" && a === "S_1",
};

export const captura = { tipo: "captura", ruta: "capturas/ok.png" };

export function acta(
  overrides: Record<string, unknown> = {},
  fichaOverrides: Record<string, unknown> = {},
) {
  return {
    version: 1,
    fichas: [
      {
        id: "F1",
        resumen: "Bien",
        promesas: [
          { id: "F1.a", estado: "verificada", evidencias: [captura] },
          { id: "F1.b", estado: "no_ensayada", motivo: "sin canal" },
        ],
        ...fichaOverrides,
      },
    ],
    ...overrides,
  };
}

export function input(overrides: Partial<CheckInput> = {}): CheckInput {
  return {
    ensayo,
    fichas: [{ archivo: "fichas/f1.yaml", ficha }],
    seal,
    manifest,
    acta: acta(),
    probe,
    ...overrides,
  };
}

export const problemsOf = (value: CheckInput): string[] => {
  const result = checkActa(value);
  return result.ok ? [] : result.problemas.map((p) => `${p.donde}: ${p.mensaje}`);
};

export const withEvidence = (evidencias: unknown[]) =>
  input({
    acta: acta(
      {},
      {
        promesas: [
          { id: "F1.a", estado: "verificada", evidencias },
          { id: "F1.b", estado: "no_ensayada", motivo: "sin canal" },
        ],
      },
    ),
  });
