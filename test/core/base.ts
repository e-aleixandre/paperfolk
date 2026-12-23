import type { CheckInput, EvidenceProbe, SnapshotInfo } from "../../src/core/check.js";
import { checkReport } from "../../src/core/check.js";
import type { Rehearsal, Sheet } from "../../src/core/schemas.js";

// Shared, in-memory rehearsal for the judge's tests: one sheet, two
// snapshots, a sealed manifest and a probe that knows which files exist.

export const rehearsal: Rehearsal = {
  version: 1,
  product: { name: "Comanda", revision: "main@1", repo: "repo" },
  timezone: "Europe/Madrid",
  snapshot: {
    command: ["./snapshot.sh"],
    timeout_seconds: 60,
    format: "json",
    read_only: true,
    read_only_how: "read-only user",
    ignore_fields: ["captured_at"],
  },
  teardown: [],
};

export const sheet: Sheet = {
  version: 1,
  id: "C1",
  customer: "Tavern",
  profile: "preloaded",
  starting_point: "menu ready",
  roles: [{ role: "owner", device: "desktop" }],
  promises: [
    { id: "C1.a", text: "Books a group", critical: true },
    { id: "C1.b", text: "Notifications", critical: false },
  ],
  day_1: ["Book"],
  day_2: [],
};

export const manifest = { "rehearsal.yaml": "a".repeat(64), "sheets/c1.yaml": "b".repeat(64) };
export const seal = {
  paperfolk_seal: 1,
  sealed_at: "2026-12-18T08:00:00.000Z",
  complaints_required: true,
  files: manifest,
};
export const diaries = [{ file: "diaries/C1-day1.md", text: "## Complaints\n\nNone\n" }];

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
  snap("S_0", { captured_at: "1", accounts: [{ id: "t", tables: [] }], summary: { tables: 0 } }),
  snap(
    "S_1",
    {
      captured_at: "2",
      accounts: [{ id: "t", tables: [{ id: 1 }] }],
      summary: { tables: 1 },
    },
    { taken_at: "2026-12-18T08:20:00.000Z" },
  ),
  snap("S_2", { accounts: [] }, { taken_at: "2026-12-18T08:30:00.000Z" }),
];

export const probe: EvidenceProbe = {
  image: (path) => path === "screenshots/ok.png",
  codeLines: (repo, path) => (repo === "repo" && path === "src/app.ts" ? 100 : null),
  snapshots,
  diffFile: (from, to) => from === "S_0" && to === "S_1",
};

export const screenshot = { type: "screenshot", path: "screenshots/ok.png" };

export function report(
  overrides: Record<string, unknown> = {},
  sheetOverrides: Record<string, unknown> = {},
) {
  return {
    version: 1,
    sheets: [
      {
        id: "C1",
        summary: "Fine",
        promises: [
          { id: "C1.a", state: "verified", evidence: [screenshot] },
          { id: "C1.b", state: "untested", reason: "no channel" },
        ],
        ...sheetOverrides,
      },
    ],
    ...overrides,
  };
}

export function input(overrides: Partial<CheckInput> = {}): CheckInput {
  return {
    rehearsal,
    sheets: [{ file: "sheets/c1.yaml", sheet }],
    seal,
    manifest,
    report: report(),
    probe,
    diaries,
    ...overrides,
  };
}

export const problemsOf = (value: CheckInput): string[] => {
  const result = checkReport(value);
  return result.ok ? [] : result.problems.map((p) => `${p.where}: ${p.message}`);
};

export const withEvidence = (evidence: unknown[]) =>
  input({
    report: report(
      {},
      {
        promises: [
          { id: "C1.a", state: "verified", evidence },
          { id: "C1.b", state: "untested", reason: "no channel" },
        ],
      },
    ),
  });
