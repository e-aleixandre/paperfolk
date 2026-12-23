import { coherence } from "./coherence.js";
import {
  COMPLAINTS_NOT_CHECKED,
  type ComplaintTally,
  checkComplaints,
  type DiaryFile,
} from "./complaints.js";
import { type Change, diffSnapshots, underPath } from "./diff.js";
import { type Parsed, type Problem, parseWith } from "./issues.js";
import {
  type Evidence,
  type Manifest,
  type PromiseRecord,
  type Rehearsal,
  type Report,
  ReportSchema,
  type Seal,
  SealSchema,
  type Sheet,
  type SheetPromise,
  type SheetReport,
} from "./schemas.js";
import { describeDrift, driftOf } from "./seal.js";
import { lookupPath } from "./snapshot-path.js";
import { type ComputedVerdict, computeVerdict, exitFor, type Outcome } from "./verdict.js";

// The deterministic judge. It never trusts the record it is given: every
// promise sold must have a stated outcome, every outcome and finding must
// point at evidence that exists, the inputs must match the seal, and the
// verdict is recomputed from the rules and compared with any written one.

export type SnapshotInfo = {
  readonly tag: string;
  readonly taken_at: string;
  readonly after_intervention: boolean;
  readonly reader_sha256: Readonly<Record<string, string>>;
  readonly data: unknown;
};

/** What the shell can tell the judge about the disk, without the judge doing I/O. */
export type EvidenceProbe = {
  /** An image file (by its first bytes), not a symlink, inside the rehearsal folder. */
  image(path: string): boolean;
  /** Line count of a file in a declared product checkout, or null when it is not there. */
  codeLines(repo: string, path: string): number | null;
  /** Every snapshots/<tag>.json on disk. */
  readonly snapshots: ReadonlyArray<SnapshotInfo>;
  /** Whether snapshots/diff-<from>-<to>.txt exists, so the report can link to it. */
  diffFile(from: string, to: string): boolean;
};

export type SheetFile = { readonly file: string; readonly sheet: Sheet };

export type CheckInput = {
  readonly rehearsal: Rehearsal;
  readonly sheets: ReadonlyArray<SheetFile>;
  /** Parsed seal.json, or null when the file is missing. */
  readonly seal: unknown;
  /** Hashes of the sealable files as they are now. */
  readonly manifest: Manifest;
  /** Parsed report.json, or null when the file is missing. */
  readonly report: unknown;
  readonly probe: EvidenceProbe;
  /** Every file under diaries/. */
  readonly diaries: ReadonlyArray<DiaryFile>;
  /** Integrity notices found by the shell (checkout state, unfilled bets). */
  readonly notices?: ReadonlyArray<string>;
};

export type EvaluatedSheet = {
  readonly sheet: Sheet;
  readonly report: SheetReport;
  readonly outcomes: ReadonlyArray<Outcome>;
  readonly computed: ComputedVerdict;
};

export type CheckResult =
  | { readonly ok: false; readonly problems: ReadonlyArray<Problem> }
  | {
      readonly ok: true;
      readonly report: Report;
      readonly seal: Seal;
      readonly sheets: ReadonlyArray<EvaluatedSheet>;
      readonly notices: ReadonlyArray<string>;
      /** Null when the rehearsal was first sealed before complaints were checked. */
      readonly complaints: ComplaintTally | null;
      readonly exit: 0 | 1 | 3;
    };

/** Splits a code reference already validated by the schema ("path:12" or "path:12-20"). */
export function parseCodeRef(ref: string): { file: string; start: number; end: number } {
  const at = ref.lastIndexOf(":");
  const [start, end] = ref.slice(at + 1).split("-");
  const first = Number(start);
  return { file: ref.slice(0, at), start: first, end: end === undefined ? first : Number(end) };
}

/**
 * A dotted field of snapshot data (numeric indices or [key=value] selectors) as comparable text, or null when it is not
 * there. In a text snapshot the field is a fragment: present or not.
 */
export function fieldValue(data: unknown, field: string): string | null {
  if (typeof data === "string") return data.includes(field) ? "present" : null;
  const found = lookupPath(data, field);
  return found.found ? (JSON.stringify(found.value) ?? "undefined") : null;
}

/** Whether a dotted field exists in snapshot data (or appears in a text snapshot). */
export const hasField = (data: unknown, field: string): boolean => fieldValue(data, field) !== null;

/** Which declared checkout a code path belongs to, and the path inside it. */
export function repoFor(
  product: Rehearsal["product"],
  file: string,
): { readonly repo: string; readonly path: string } | string {
  if (product.repos !== undefined) {
    const slash = file.indexOf("/");
    const name = slash < 0 ? "" : file.slice(0, slash);
    const repo = Object.hasOwn(product.repos, name) ? product.repos[name] : undefined;
    if (repo !== undefined) return { repo, path: file.slice(slash + 1) };
    const names = Object.keys(product.repos).join(", ");
    return `${file} does not start with a repository of product.repos (${names}/…)`;
  }
  if (product.repo !== undefined) return { repo: product.repo, path: file };
  return `declare product.repo (or product.repos) in rehearsal.yaml to check ${file}`;
}

type Ctx = {
  readonly input: CheckInput;
  readonly problems: Problem[];
  readonly notices: string[];
};

const add = (ctx: Ctx, where: string, message: string): void => {
  ctx.problems.push({ where, message });
};

function codeProblem(ref: string, ctx: Ctx): string | null {
  const parsed = parseCodeRef(ref);
  const target = repoFor(ctx.input.rehearsal.product, parsed.file);
  if (typeof target === "string") return target;
  if (parsed.end < parsed.start) return `the range of ${ref} runs backwards`;
  const lines = ctx.input.probe.codeLines(target.repo, target.path);
  if (lines === null) return `${parsed.file} does not exist in the repository`;
  return parsed.end > lines
    ? `${ref} points past the end of ${parsed.file} (${lines} lines)`
    : null;
}

const snapshotOf = (ctx: Ctx, tag: string): SnapshotInfo | undefined =>
  ctx.input.probe.snapshots.find((s) => s.tag === tag);

const changesOf = (before: SnapshotInfo, after: SnapshotInfo, ctx: Ctx): Change[] => {
  const { ignore_fields, label_field } = ctx.input.rehearsal.snapshot;
  return diffSnapshots(before.data, after.data, ignore_fields, label_field);
};

// The exact path, or a prefix of it; the readable path of the .txt
// ("wines[id=7] (Napa Cabernet).soldout") only as a whole, since its label is data.
const changesAt = (changes: ReadonlyArray<Change>, change: string): boolean =>
  changes.some((c) => underPath(c.path, change) || c.readable === change);

// The changes are recomputed from the two snapshots, never read from the
// diff file, so a hand-written diff proves nothing.
function diffProblem(
  from: string,
  to: string,
  change: string | undefined,
  ctx: Ctx,
): string | null {
  const before = snapshotOf(ctx, from);
  const after = snapshotOf(ctx, to);
  const missing = [before === undefined ? from : null, after === undefined ? to : null].filter(
    (tag) => tag !== null,
  );
  if (before === undefined || after === undefined) {
    return `missing snapshots/${missing.join(".json and snapshots/")}.json`;
  }
  if (Date.parse(before.taken_at) >= Date.parse(after.taken_at)) {
    return `${from} is not earlier than ${to}: a diff goes from the earlier snapshot to the later one`;
  }
  if (!ctx.input.probe.diffFile(from, to)) {
    return `missing snapshots/diff-${from}-${to}.txt: from the rehearsal folder, run npx paperfolk snapshot ${to} --diff ${from}`;
  }
  const changes = changesOf(before, after, ctx);
  const paths = changes.map((c) => c.path);
  if (change === undefined || changesAt(changes, change)) return null;
  if (paths.length === 0) {
    return `the diff ${from} → ${to} is empty: it proves no change in "${change}"`;
  }
  const some = paths.slice(0, 3).map((path) => `"${path}"`);
  const more = paths.length > 3 ? ` and ${paths.length - 3} more` : "";
  return `the diff ${from} → ${to} has no change in "${change}": it changes ${some.join(", ")}${more}`;
}

function fieldProblem(found: SnapshotInfo, field: string | undefined, tag: string): string | null {
  if (field === undefined || hasField(found.data, field)) return null;
  const why = typeof found.data === "string" ? null : lookupPath(found.data, field);
  const detail = why !== null && !why.found ? ` (${why.reason})` : "";
  return `snapshot ${tag} does not contain "${field}"${detail}`;
}

/** Why a piece of evidence cannot be verified on disk, or null when it can. */
function evidenceProblem(evidence: Evidence, ctx: Ctx): string | null {
  switch (evidence.type) {
    case "screenshot":
      return ctx.input.probe.image(evidence.path)
        ? null
        : `screenshot ${evidence.path} does not exist or is not a regular image inside the rehearsal`;
    case "code":
      return codeProblem(evidence.ref, ctx);
    case "snapshot": {
      const found = snapshotOf(ctx, evidence.tag);
      if (found === undefined) {
        return `missing snapshots/${evidence.tag}.json: from the rehearsal folder, run npx paperfolk snapshot ${evidence.tag}`;
      }
      return fieldProblem(found, evidence.field, evidence.tag);
    }
    case "diff":
      return diffProblem(evidence.from, evidence.to, evidence.change, ctx);
  }
}

function checkEvidence(list: ReadonlyArray<Evidence>, where: string, ctx: Ctx): void {
  list.forEach((evidence, index) => {
    const problem = evidenceProblem(evidence, ctx);
    if (problem !== null) add(ctx, `${where}.evidence[${index}]`, problem);
  });
}

// Whether a piece of evidence shows that what this promise names changed: a diff
// whose `change` really changes, or a snapshot `field` whose value differs
// from the first snapshot. With several customers a diff is rarely empty, so
// "something changed" proves nothing about this one.
function provesStateChange(e: Evidence, ctx: Ctx): boolean {
  if (e.type === "snapshot") {
    const snaps = [...ctx.input.probe.snapshots];
    const first = snaps.sort((x, y) => Date.parse(x.taken_at) - Date.parse(y.taken_at))[0];
    const at = snapshotOf(ctx, e.tag);
    if (e.field === undefined || first === undefined || at === undefined) return false;
    const now = fieldValue(at.data, e.field);
    return first.tag !== e.tag && now !== null && now !== fieldValue(first.data, e.field);
  }
  if (e.type !== "diff" || e.change === undefined) return false;
  const before = snapshotOf(ctx, e.from);
  const after = snapshotOf(ctx, e.to);
  if (before === undefined || after === undefined) return false;
  return changesAt(changesOf(before, after, ctx), e.change);
}

// A promise that writes state is not verified by what the screen showed: a
// "Saved" toast over a failed write looks the same in a screenshot. This
// holds for a plain verification and for one that needed a delivery setup.
function checkMutation(promise: SheetPromise, record: PromiseRecord, at: string, ctx: Ctx): void {
  if (promise.mutates_state !== true) return;
  const holds =
    record.state === "verified" ||
    (record.state === "after_intervention" && record.intervention.type === "delivery_setup");
  if (!holds) return;
  if (record.evidence.some((e) => provesStateChange(e, ctx))) return;
  if (record.no_reader === undefined) {
    add(
      ctx,
      at,
      "changes state (mutates_state: true) and nothing proves the change: cite a diff with a change (the path that changed) or a snapshot with a field that differs from the first snapshot, or explain in no_reader why the reader cannot see it",
    );
  } else {
    ctx.notices.push(
      `${promise.id} changes state and was accepted without a reader: ${record.no_reader}`,
    );
  }
}

function evaluateSheet(sheetFile: SheetFile, sr: SheetReport, ctx: Ctx): EvaluatedSheet {
  const { sheet, file } = sheetFile;
  const where = `report.json → sheets[${sheet.id}]`;
  const before = ctx.problems.length;
  const declared = new Map(sheet.promises.map((promise) => [promise.id, promise]));
  const outcomes: Outcome[] = [];
  for (const record of sr.promises) {
    const at = `${where}.promises[${record.id}]`;
    const promise = declared.get(record.id);
    if (promise === undefined) {
      add(
        ctx,
        at,
        `${file} does not declare this promise; promises are sold in the sheet, before sealing`,
      );
    } else if (outcomes.some((o) => o.promise.id === record.id)) {
      add(ctx, at, "duplicate promise");
    } else {
      if (record.state !== "untested") checkEvidence(record.evidence, at, ctx);
      checkMutation(promise, record, at, ctx);
      outcomes.push({ promise, record });
    }
  }
  for (const promise of sheet.promises) {
    if (!outcomes.some((o) => o.promise.id === promise.id)) {
      add(
        ctx,
        where,
        `missing promise ${promise.id} ("${promise.text}"): give it the state verified, failed, after_intervention or untested`,
      );
    }
  }
  const computed = computeVerdict(outcomes, sr.delivery_conditions);
  const written = sr.written_verdict;
  if (ctx.problems.length === before && written !== undefined && written !== computed.verdict) {
    const because = computed.reasons.length > 0 ? computed.reasons : computed.conditions;
    const reason =
      because.length > 0 ? `: ${because.map((t) => t.replace(/\.$/, "")).join("; ")}` : "";
    add(
      ctx,
      `${where}.written_verdict`,
      `says "${written}" but the rules give "${computed.verdict}"${reason}. Fix the states or remove written_verdict`,
    );
  }
  return { sheet, report: sr, outcomes, computed };
}

function evaluateSheets(report: Report, ctx: Ctx): EvaluatedSheet[] {
  const byId = new Map(ctx.input.sheets.map((f) => [f.sheet.id, f]));
  const out: EvaluatedSheet[] = [];
  for (const sr of report.sheets) {
    const sheetFile = byId.get(sr.id);
    if (sheetFile === undefined) {
      add(ctx, `report.json → sheets[${sr.id}]`, "no sheet with that id in sheets/");
    } else if (out.some((e) => e.sheet.id === sr.id)) {
      add(ctx, `report.json → sheets[${sr.id}]`, "duplicate sheet");
    } else {
      out.push(evaluateSheet(sheetFile, sr, ctx));
    }
  }
  for (const { sheet, file } of ctx.input.sheets) {
    if (!report.sheets.some((sr) => sr.id === sheet.id)) {
      add(ctx, "report.json → sheets", `missing sheet ${sheet.id} (${file})`);
    }
  }
  return out;
}

function checkFindings(report: Report, ctx: Ctx): void {
  const byId = new Map(ctx.input.sheets.map((f) => [f.sheet.id, f.sheet]));
  const seen = new Set<string>();
  for (const finding of report.findings) {
    const where = `report.json → findings[${finding.id}]`;
    if (seen.has(finding.id)) add(ctx, where, "duplicate finding");
    seen.add(finding.id);
    const sheet = byId.get(finding.sheet);
    if (sheet === undefined) add(ctx, where, `sheet ${finding.sheet} does not exist`);
    const promise = finding.promise;
    if (
      sheet !== undefined &&
      promise !== undefined &&
      !sheet.promises.some((p) => p.id === promise)
    ) {
      add(ctx, where, `sheet ${sheet.id} does not declare promise ${promise}`);
    }
    checkEvidence(finding.evidence, where, ctx);
  }
  const refs = [
    ...report.dismissed.map((d, i) => ({ sheet: d.sheet, where: `report.json → dismissed[${i}]` })),
    ...report.untested.map((n, i) => ({ sheet: n.sheet, where: `report.json → untested[${i}]` })),
  ];
  for (const ref of refs) {
    if (ref.sheet !== undefined && !byId.has(ref.sheet)) {
      add(ctx, ref.where, `sheet ${ref.sheet} does not exist`);
    }
  }
}

function parseSeal(input: CheckInput, ctx: Ctx): Seal | null {
  if (input.seal === null) {
    add(
      ctx,
      "seal.json",
      "missing: before opening the browser, run this from the rehearsal folder: npx paperfolk seal",
    );
    return null;
  }
  const parsed: Parsed<Seal> = parseWith(SealSchema, input.seal, "seal.json");
  if (!parsed.ok) {
    ctx.problems.push(...parsed.problems);
    return null;
  }
  for (const line of describeDrift(driftOf(parsed.value.files, input.manifest))) {
    add(ctx, "seal.json", `${line}: what was sealed is no longer what was rehearsed`);
  }
  return parsed.value;
}

export function checkReport(input: CheckInput): CheckResult {
  const ctx: Ctx = { input, problems: [], notices: [...(input.notices ?? [])] };
  const seal = parseSeal(input, ctx);
  if (input.report === null) {
    add(
      ctx,
      "report.json",
      "missing: the stage manager writes it when closing the rehearsal (see SKILL.md, Phase 4)",
    );
    return { ok: false, problems: ctx.problems };
  }
  const parsed = parseWith(ReportSchema, input.report, "report.json");
  if (!parsed.ok) return { ok: false, problems: [...ctx.problems, ...parsed.problems] };
  const sheets = evaluateSheets(parsed.value, ctx);
  checkFindings(parsed.value, ctx);
  const complaints =
    seal?.complaints_required === true
      ? checkComplaints(input.diaries, sheets, parsed.value)
      : null;
  ctx.problems.push(...(complaints?.problems ?? []));
  ctx.notices.push(...(complaints?.notices ?? [COMPLAINTS_NOT_CHECKED]));
  if (seal === null || ctx.problems.length > 0) return { ok: false, problems: ctx.problems };
  const { problems, notices } = coherence({
    seal,
    report: parsed.value,
    sheets,
    snapshots: input.probe.snapshots,
  });
  if (problems.length > 0) return { ok: false, problems };
  const exit = exitFor(sheets.map((s) => s.computed.verdict));
  return {
    ok: true,
    report: parsed.value,
    seal,
    sheets,
    notices: [...ctx.notices, ...notices],
    complaints: complaints === null ? null : complaints.tally,
    exit,
  };
}
