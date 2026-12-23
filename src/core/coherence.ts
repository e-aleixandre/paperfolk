import type { EvaluatedSheet, SnapshotInfo } from "./check.js";
import type { Problem } from "./issues.js";
import type { Blocker, Evidence, Finding, PromiseRecord, Report, Seal } from "./schemas.js";
import { type Outcome, promiseLabel } from "./verdict.js";

// Rules that tie the parts of the record together: the timeline (seal
// before any snapshot, interventions owned up to), and findings that must
// agree with the state of the promise they name. Each one closes a way in
// which an honest-looking report could still reach a softer verdict.

export type CoherenceInput = {
  readonly seal: Seal;
  readonly report: Report;
  readonly sheets: ReadonlyArray<EvaluatedSheet>;
  readonly snapshots: ReadonlyArray<SnapshotInfo>;
};

type Out = { problems: Problem[]; notices: string[] };

const firstSeal = (seal: Seal): string => seal.history[0]?.sealed_at ?? seal.sealed_at;

function timeline(input: CoherenceInput, out: Out): void {
  const sealedAt = Date.parse(firstSeal(input.seal));
  for (const snap of input.snapshots) {
    if (Date.parse(snap.taken_at) < sealedAt) {
      out.problems.push({
        where: `snapshots/${snap.tag}.json`,
        message: `taken before the first seal (${firstSeal(input.seal)}): without a prior seal blindness cannot be shown; redo the rehearsal and seal first`,
      });
    }
  }
  const rescued = input.snapshots.filter((s) => s.after_intervention).map((s) => s.tag);
  const owned =
    input.report.findings.some((h) => h.after_intervention) ||
    input.sheets.some((s) => s.outcomes.some((r) => r.record.state === "after_intervention"));
  if (rescued.length > 0 && !owned) {
    out.problems.push({
      where: "report.json",
      message: `${rescued.join(", ")} was taken AFTER_INTERVENTION, but no promise or finding is marked after_intervention`,
    });
  }
  readers(input, out);
  for (const entry of input.seal.history) {
    const when =
      entry.prior_snapshots.length > 0
        ? `with ${entry.prior_snapshots.join(", ")} already taken`
        : "before the first snapshot";
    const what = entry.changes.length > 0 ? `: ${entry.changes.join("; ")}` : "";
    out.notices.push(`re-sealed ${when}${what}`);
  }
}

function evidenceOf(input: CoherenceInput): Evidence[] {
  return [
    ...input.sheets.flatMap((s) =>
      s.outcomes.flatMap((r) => (r.record.state === "untested" ? [] : r.record.evidence)),
    ),
    ...input.report.findings.flatMap((h) => h.evidence),
  ];
}

// Two snapshots read by different readers are not comparable: a changed
// query can add or hide rows on its own. Only the snapshots the record cites
// must agree; a change elsewhere is still shown.
function readers(input: CoherenceInput, out: Out): void {
  const cited = new Set(
    evidenceOf(input).flatMap((e) =>
      e.type === "snapshot" ? [e.tag] : e.type === "diff" ? [e.from, e.to] : [],
    ),
  );
  const byReader = new Map<string, string[]>();
  for (const snap of input.snapshots.filter((s) => cited.has(s.tag))) {
    const key = JSON.stringify(snap.reader_sha256);
    byReader.set(key, [...(byReader.get(key) ?? []), snap.tag]);
  }
  if (byReader.size > 1) {
    const groups = [...byReader.values()].map((tags) => tags.join(", "));
    out.problems.push({
      where: "snapshots/",
      message: `the state reader changed between cited snapshots (${groups.join(" | ")}): diffs across different readers prove nothing; repeat the reads with the same reader`,
    });
    return;
  }
  const all = new Set(input.snapshots.map((s) => JSON.stringify(s.reader_sha256)));
  if (all.size > 1) out.notices.push("the state reader changed between uncited snapshots");
}

/** The sheet whose untested promise an entry of `untested` repeats word for word. */
export function untestedTwin(
  entry: Report["untested"][number],
  sheets: ReadonlyArray<EvaluatedSheet>,
): EvaluatedSheet | undefined {
  return sheets.find(
    (s) =>
      (entry.sheet === undefined || entry.sheet === s.sheet.id) &&
      s.outcomes.some((r) => r.record.state === "untested" && r.promise.text === entry.text),
  );
}

// A promise left unrehearsed is already listed in the "Untested" list.
function duplicates(input: CoherenceInput, out: Out): void {
  for (const entry of input.report.untested) {
    const twin = untestedTwin(entry, input.sheets);
    if (twin !== undefined) {
      out.notices.push(
        `"${entry.text}" is in untested and already an untested promise of ${twin.sheet.id}: the report shows it once`,
      );
    }
  }
}

// The blocker a promise's state stands for: what failed, or what a rescue carried.
function blockerOf(record: PromiseRecord): Blocker | null {
  if (record.state === "failed") return record.blocked_by;
  if (record.state !== "after_intervention") return null;
  return record.intervention.type === "rescue" ? record.intervention.blocked_by : "delivery";
}

function findings(input: CoherenceInput, out: Out): void {
  for (const finding of input.report.findings) {
    const evaluated = input.sheets.find((s) => s.sheet.id === finding.sheet);
    const outcome = evaluated?.outcomes.find((r) => r.promise.id === finding.promise);
    if (finding.severity !== "blocker" || outcome === undefined) continue;
    const where = `report.json → findings[${finding.id}]`;
    const blocker = blockerOf(outcome.record);
    if (blocker === null) {
      out.problems.push({
        where,
        message: `blocks ${finding.promise}, but that promise is "${outcome.record.state}": a blocker requires failed or after_intervention`,
      });
    } else if (finding.area !== "delivery" && blocker !== finding.area) {
      out.problems.push({
        where,
        message: `is a ${finding.area} blocker, but ${finding.promise} is recorded as a ${blocker} blocker: match the area or fix the state`,
      });
    }
  }
  for (const s of input.sheets) {
    const delivery = input.report.findings.filter(
      (h) => h.sheet === s.sheet.id && h.area === "delivery",
    );
    if (delivery.length > 0 && s.computed.verdict === "ship") {
      out.problems.push({
        where: `report.json → sheets[${s.sheet.id}]`,
        message: `has delivery findings (${delivery.map((h) => h.id).join(", ")}): write the guidance or setup in delivery_conditions`,
      });
    }
  }
}

// A snapshot taken after an intervention holds the stage manager's changes, so it
// cannot prove on its own that the customer achieved a verified promise.
function rescuedEvidence(input: CoherenceInput, out: Out): void {
  const rescued = new Set(input.snapshots.filter((s) => s.after_intervention).map((s) => s.tag));
  for (const s of input.sheets) {
    for (const { record } of s.outcomes) {
      if (record.state !== "verified") continue;
      for (const e of record.evidence) {
        const tag = e.type === "snapshot" ? e.tag : e.type === "diff" ? e.to : null;
        if (tag === null || !rescued.has(tag)) continue;
        out.problems.push({
          where: `report.json → sheets[${s.sheet.id}].promises[${record.id}]`,
          message: `${tag} includes the stage manager's intervention and does not prove what the customer did: cite a diff that starts at ${tag} or mark the promise after_intervention`,
        });
      }
    }
  }
}

/** Findings that name a promise recorded as verified. */
export function findingsAgainst(
  sheet: string,
  { promise, record }: Outcome,
  findings: ReadonlyArray<Finding>,
): Finding[] {
  if (record.state !== "verified") return [];
  return findings.filter((f) => f.sheet === sheet && f.promise === promise.id);
}

// Usually right (a friction makes a kept promise harder), so not an error. But
// a green over a finding that breaks the promise looks exactly the same.
function contradicted(input: CoherenceInput, out: Out): void {
  const named = input.sheets.flatMap((s) =>
    s.outcomes.flatMap((outcome) => {
      const against = findingsAgainst(s.sheet.id, outcome, input.report.findings);
      const label = promiseLabel(s.sheet.id, outcome.promise.id);
      return against.length === 0 ? [] : [`${label} (${against.map((f) => f.id).join(", ")})`];
    }),
  );
  if (named.length > 0) {
    out.notices.push(
      `verified promises with a finding: ${named.join("; ")}. Read each finding beside its promise: if an essential part does not work, the promise is failed`,
    );
  }
}

export function coherence(input: CoherenceInput): Out {
  const out: Out = { problems: [], notices: [] };
  timeline(input, out);
  findings(input, out);
  rescuedEvidence(input, out);
  duplicates(input, out);
  contradicted(input, out);
  return out;
}
