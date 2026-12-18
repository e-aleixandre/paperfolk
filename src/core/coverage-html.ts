import {
  CAPABILITY_STATES,
  type CapabilityCoverage,
  type CapabilityState,
  type Coverage,
  gaps,
  percent,
} from "./coverage.js";
import { EMPTY, type Html, hrefTo, html } from "./html.js";
import { documentPage, notices } from "./report-frame.js";

export type CoverageModel = {
  readonly coverage: Extract<Coverage, { ok: true }>;
  readonly version: string;
};

type Results = CoverageModel["coverage"];

export const STATE_LABEL: Readonly<Record<CapabilityState, string>> = {
  verified: "Verified",
  after_intervention: "After intervention",
  partial: "Partial",
  failed: "Failed",
  untested: "Untested",
  not_testable: "Not testable",
};

const PROMISE_LABEL = {
  verified: "verified",
  failed: "failed",
  after_intervention: "after intervention",
  untested: "untested",
} as const;

function summarySection({ summary, rehearsals }: Results): Html {
  const { byState, applicable, covered, total } = summary;
  const attempted = percent(covered, summary);
  const verified = percent(byState.verified, summary);
  const failed = percent(byState.failed, summary, true);
  const headline =
    applicable === 0
      ? "No capability in the map can be rehearsed in this environment"
      : `${attempted} % of the product covered; ${verified} % verified`;
  const measured =
    applicable === 0
      ? headline
      : `${covered} of ${applicable} testable capabilities attempted · ${byState.failed} failed (${failed}%)`;
  const rate = (n: number) => (applicable === 0 ? "—" : `${n}%`);
  // Bar segments use raw counts, not rounded percentages. The legend also
  // accounts for capabilities intentionally outside the denominator.
  const segments = CAPABILITY_STATES.filter((s) => s !== "not_testable" && byState[s] > 0).map(
    (s) => html`<span class="s-${s}" style="flex-grow:${byState[s]}"></span>`,
  );
  const legend = CAPABILITY_STATES.map(
    (s) => html`<li><i class="s-${s}"></i>${STATE_LABEL[s]} <b>${byState[s]}</b></li>`,
  );
  return html`<section class="overview">
<div class="heading"><div><div class="kicker">${rehearsals.length} ${rehearsals.length === 1 ? "rehearsal" : "rehearsals"} · ${total} ${total === 1 ? "capability" : "capabilities"}</div>
<h1>Coverage Map</h1><p class="lead">${measured}</p></div>
<svg class="map-art" viewBox="0 0 142 102" stroke="#392b20" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" fill="none" aria-hidden="true">
<path d="M11 64 72 97 131 64M11 40 71 8 131 40" stroke-dasharray="3 4" stroke="#967352"/>
${["46 16", "15 32", "77 32", "46 49"].map((point) => html`<g transform="translate(${point})"><path d="M1 14 26 1 50 14 25 27Z" fill="#fffdf7"/><path d="M1 14V21L25 34V27ZM25 27 50 14V21L25 34Z" fill="#e6dccb"/></g>`)}
<g transform="translate(77 16)"><path d="M1 14 26 1 50 14 25 27Z" fill="#ffb440"/><path d="M1 14V21L25 34V27ZM25 27 50 14V21L25 34Z" fill="#dc7407"/></g></svg></div>
<dl class="figures" aria-label="${headline}">
<div><dt>Covered</dt><dd>${rate(attempted)}</dd></div>
<div class="verified"><dt>Verified</dt><dd>${rate(verified)}</dd></div>
<div class="failed"><dt>Failed</dt><dd>${byState.failed}</dd></div>
<div><dt>Untested</dt><dd>${byState.untested}</dd></div></dl>
<div class="bar" role="img" aria-label="${covered} of ${applicable} capabilities covered">${segments}</div>
<ul class="legend">${legend}</ul>
<p class="key">A failed capability counts as covered, never as verified. Percentages exclude capabilities marked “Not testable”.</p></section>`;
}

function pending(coverage: Results): Html {
  const open = gaps(coverage.capabilities);
  if (open.length === 0) {
    return html`<section class="first"><h2>Open gaps</h2><p class="none">Every testable capability has been attempted and none has failed.</p></section>`;
  }
  const rows = open.map(
    (
      c,
    ) => html`<li><a href="#cap-${coverage.capabilities.indexOf(c)}"><span class="st ${c.state}">${STATE_LABEL[c.state]}</span>
<strong>${c.capability.title}</strong><small>${c.capability.id} · ${c.capability.domain}${c.capability.critical ? " · critical" : ""}</small></a></li>`,
  );
  return html`<section class="first gaps"><h2>Open gaps · ${open.length}</h2><ol>${rows}</ol></section>`;
}

function attempts(c: CapabilityCoverage, reports: ReadonlyMap<string, string | null>): Html {
  const reason = c.state === "not_testable" ? c.capability.untestable_reason : undefined;
  const why =
    reason !== undefined
      ? html`<p class="none">${reason}</p>`
      : c.attempts.length === 0
        ? html`<p class="none">No rehearsal has touched it yet.</p>`
        : EMPTY;
  if (c.attempts.length === 0) return why;
  const rows = c.attempts.map((a) => {
    const report = reports.get(a.rehearsal) ?? null;
    const where =
      report === null
        ? html`${a.rehearsal}`
        : html`<a href="${hrefTo("", report)}">${a.rehearsal}</a>`;
    return html`<li>${a.promise} · ${a.rescue ? "rescued (counts as failed)" : PROMISE_LABEL[a.state]} <small>(${where} · ${a.sheet})</small></li>`;
  });
  return html`${why}<ul class="attempts">${rows}</ul>`;
}

function domains({ capabilities, rehearsals }: Results): Html {
  const reports = new Map(rehearsals.map((r) => [r.name, r.report]));
  const groups = new Map<string, Html[]>();
  capabilities.forEach((c, i) => {
    const { domain, title, critical, id } = c.capability;
    const rows = groups.get(domain) ?? [];
    const crit = critical ? html` <span class="crit">· critical</span>` : EMPTY;
    const conflict = c.conflict ? html`<span class="tag">CONFLICT</span>` : EMPTY;
    rows.push(html`<li id="cap-${i}"><div><strong>${title}</strong><small>${id}${crit}</small></div>
<div><span class="st ${c.state}">${STATE_LABEL[c.state]}</span>${conflict}</div>
<div>${attempts(c, reports)}</div></li>`);
    groups.set(domain, rows);
  });
  const sections = Array.from(
    groups,
    ([domain, rows]) => html`<section class="domain">
<h3>${domain}</h3><div class="rubric"><span>Capability</span><span>State</span><span>Promises that test it</span></div>
<ul class="capabilities">${rows}</ul></section>`,
  );
  return html`<section class="block" id="capabilities"><h2>By domain</h2>${sections}</section>`;
}

export function renderCoverage({ coverage, version }: CoverageModel): string {
  const { map, rehearsals } = coverage;
  const revision = map.revision ?? [...new Set(rehearsals.map((r) => r.revision))].join(" · ");
  const count = rehearsals.length;
  return documentPage({
    title: "Coverage Map",
    file: "coverage.html",
    product: map.product,
    revision,
    content: html`${summarySection(coverage)}${pending(coverage)}${notices("Notices", coverage.notices)}${domains(coverage)}`,
    footer: html`<p>Generated by Paperfolk ${version} with <code>paperfolk coverage</code> from map.yaml and ${count} ${count === 1 ? "intact report" : "intact reports"}.</p>
<p>Covered means attempted with evidence that passes <code>paperfolk check</code>. One attempt does not certify every combination of role, device and data.</p>`,
  });
}
