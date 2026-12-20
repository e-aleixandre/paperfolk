import type {
  CapabilityTrend,
  CoverageComparison,
  PromiseLevel,
  PromiseTrend,
  RehearsalComparison,
  Side,
} from "./compare.js";
import { STATE_LABEL } from "./coverage-html.js";
import { EMPTY, type Html, html, reportLink } from "./html.js";
import { documentPage, notices, revisionLabel } from "./report-frame.js";

// compare.html: one page with what moved between two runs, worst news first.
// Same frame, palette and escaping as report.html; no script, no network.

type Trend = PromiseTrend | CapabilityTrend;

type Row = {
  readonly trend: Trend;
  readonly tone?: string;
  readonly title: string;
  readonly detail: string;
  readonly critical: boolean;
};

export type CompareModel = {
  readonly comparison: RehearsalComparison | CoverageComparison;
  readonly version: string;
};

export const TREND_LABEL: Readonly<Record<Trend, string>> = {
  regressed: "Regressed",
  fixed: "Fixed",
  carried_over: "Carried over",
  newly_covered: "Newly covered",
  still_failing: "Still failing",
  still_passing: "Still passing",
  unchanged: "Unchanged",
  untested: "No longer covered",
  added: "Added",
  removed: "Removed",
  other: "Other change",
};

const TONE: Readonly<Record<Trend, string>> = {
  regressed: "failed",
  fixed: "verified",
  carried_over: "untested",
  newly_covered: "partial",
  still_failing: "failed",
  still_passing: "verified",
  unchanged: "untested",
  untested: "untested",
  added: "partial",
  removed: "partial",
  other: "partial",
};

const GROUPS: ReadonlyArray<Trend> = [
  "regressed",
  "still_failing",
  "fixed",
  "newly_covered",
  "added",
  "removed",
  "other",
  "untested",
  "carried_over",
];

const LEVEL_LABEL: Readonly<Record<PromiseLevel, string>> = {
  verified: "verified",
  after_intervention: "after intervention",
  rescued: "rescued",
  failed: "failed",
  untested: "untested",
};

const VERDICT_LABEL = {
  ship: "ship",
  ship_with_help: "ship with help",
  do_not_ship: "do not ship",
  insufficient_evidence: "insufficient evidence",
} as const;

const arrow = (before: string | null, after: string | null): string =>
  `${before ?? "absent"} → ${after ?? "absent"}`;

function rehearsalRows(c: RehearsalComparison): Row[] {
  const rows: Row[] = [];
  for (const sheet of c.sheets) {
    if (sheet.trend !== "same") {
      const trend = sheet.trend === "improved" ? "fixed" : sheet.trend;
      const was = sheet.before === null ? null : VERDICT_LABEL[sheet.before];
      const is = sheet.after === null ? null : VERDICT_LABEL[sheet.after];
      rows.push({
        trend,
        title: `Verdict of ${sheet.id} · ${sheet.customer}`,
        detail: arrow(was, is),
        critical: true,
      });
    }
    for (const p of sheet.promises) {
      if (p.trend === "still_passing" || (p.trend === "other" && p.before === p.after)) continue;
      const was = p.before === null ? null : LEVEL_LABEL[p.before];
      const is = p.after === null ? null : LEVEL_LABEL[p.after];
      const detail = `${sheet.id} · ${p.id} · ${arrow(was, is)}`;
      rows.push({ trend: p.trend, title: p.text, detail, critical: p.critical });
    }
  }
  return rows;
}

const QUIET: ReadonlySet<Trend> = new Set(["still_passing", "unchanged"]);
const UNCOVERED: ReadonlySet<string> = new Set(["untested", "not_testable"]);

function coverageRows(c: CoverageComparison): Row[] {
  return c.capabilities
    .filter((x) => !QUIET.has(x.trend) && !(x.trend === "untested" && UNCOVERED.has(x.before)))
    .map((x) => ({
      trend: x.trend,
      tone: x.trend === "newly_covered" ? x.after : TONE[x.trend],
      title: x.capability.title,
      detail: `${x.capability.id} · ${arrow(STATE_LABEL[x.before].toLowerCase(), STATE_LABEL[x.after].toLowerCase())}`,
      critical: x.capability.critical,
    }));
}

function figure(label: string, n: number, tone: string): Html {
  return html`<div class="${tone}"><dt>${label}</dt><dd>${n}</dd></div>`;
}

function figures(c: RehearsalComparison | CoverageComparison): Html {
  if (c.kind === "rehearsal") {
    const n = c.promise_counts;
    return html`${figure("Regressed", c.regressions, "failed")}${figure("Fixed", n.fixed, "verified")}${figure("Still failing", n.still_failing, "failed")}${figure("Still passing", n.still_passing, "untested")}`;
  }
  const n = c.capability_counts;
  return html`${figure("Regressed", n.regressed, "failed")}${figure("Fixed", n.fixed, "verified")}${figure("Newly covered", n.newly_covered, TONE.newly_covered)}${figure("Still failing", n.still_failing, "failed")}${figure("Still passing", n.still_passing, "untested")}${figure("Carried over", n.carried_over, "untested")}`;
}

function lead(regressions: number, rows: ReadonlyArray<Row>): string {
  if (regressions > 0) {
    return `${regressions} ${regressions === 1 ? "regression" : "regressions"} since the earlier run`;
  }
  return rows.length === 0
    ? "Nothing changed between the two runs"
    : "No regressions since the earlier run";
}

function runCard(label: string, side: Side): Html {
  const runs = side.runs ?? [{ name: side.name, report: null }];
  return html`<section><div class="kicker">${label}</div>
<ul class="runs">${runs.map((r) => html`<li>${reportLink(r.name, r.report)}</li>`)}</ul>
<p class="none"><code>${revisionLabel(side.revision)}</code></p></section>`;
}

function group(trend: Trend, rows: ReadonlyArray<Row>): Html {
  const mine = rows.filter((r) => r.trend === trend);
  if (mine.length === 0) return html``;
  const items = mine.map(
    (r) =>
      html`<li><span class="st ${r.tone ?? TONE[trend]}">${TREND_LABEL[trend]}</span><div><strong>${r.title}</strong><small>${r.detail}${r.critical ? " · critical" : ""}</small></div></li>`,
  );
  if (trend === "carried_over") {
    return html`<section class="block"><details class="folded carried"><summary>Carried over · ${mine.length} not re-tested</summary><ol class="changes">${items}</ol></details></section>`;
  }
  return html`<section class="block"><h2>${TREND_LABEL[trend]} · ${mine.length}</h2><ol class="changes">${items}</ol></section>`;
}

export function renderCompare({ comparison, version }: CompareModel): string {
  const rows =
    comparison.kind === "rehearsal" ? rehearsalRows(comparison) : coverageRows(comparison);
  const what = comparison.kind === "rehearsal" ? "rehearsals" : "coverage runs";
  const { before, after } = comparison;
  const revision =
    before.revision === after.revision ? after.revision : `${before.revision} → ${after.revision}`;
  const key =
    comparison.kind === "coverage" && comparison.capability_counts.carried_over > 0
      ? html`<p class="key">Carried over means the evidence comes only from earlier runs. These capabilities were not re-tested.</p>`
      : EMPTY;
  const overview = html`<section class="overview">
<div class="heading"><div><div class="kicker">${comparison.kind === "rehearsal" ? "Rehearsal" : "Coverage"} comparison</div>
<h1>Run Comparison</h1><p class="lead">${lead(comparison.regressions, rows)}</p></div></div>
<dl class="figures" aria-label="${lead(comparison.regressions, rows)}">${figures(comparison)}</dl>${key}</section>
<div class="pair">${runCard("Before", before)}${runCard("After", after)}</div>`;
  return documentPage({
    title: "Run Comparison",
    file: "compare.html",
    product: comparison.product,
    revision,
    content: html`${overview}${notices(comparison.notices)}${GROUPS.map((t) => group(t, rows))}`,
    footer: html`<p>Generated by Paperfolk ${version} with <code>paperfolk compare</code>, re-judging both ${what} with the rules of <code>paperfolk ${comparison.kind === "rehearsal" ? "check" : "coverage"}</code>.</p>
<p>A regression is a state that got worse between the runs. It says nothing about why.</p>`,
  });
}
