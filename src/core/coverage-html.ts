import {
  type CapabilityCoverage,
  type CapabilityState,
  type Coverage,
  gaps,
  percent,
} from "./coverage.js";
import { EMPTY, type Html, hrefTo, html, trusted } from "./html.js";
import { LOGO_MARK, REPORT_CSS } from "./report-css.js";

// coverage.html: the coverage of a product across several rehearsals, on one
// self-contained page with the report's look. No script, nothing fetched; the
// only figures are the ones `paperfolk coverage` computed.

export type CoverageModel = {
  readonly coverage: Extract<Coverage, { ok: true }>;
  readonly version: string;
};

const CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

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

const COVERAGE_CSS = `
.bar{display:flex;height:14px;margin:28px 0 0;border:1px solid var(--rule);border-radius:999px;background:var(--card);overflow:hidden}
.bar span{display:block;min-width:0}
.s-verified{background:var(--ship)}.s-after_intervention{background:var(--honey)}.s-partial{background:#a8823f}
.s-failed{background:var(--stop)}.s-untested{background:repeating-linear-gradient(45deg,var(--rule) 0 4px,transparent 4px 8px)}
.s-not_testable{background:var(--unsure)}
.figures.six{grid-template-columns:repeat(6,1fr);margin-top:14px}
.figures.six dd{font-size:28px}
.figures dt i{display:inline-block;width:9px;height:9px;margin-right:6px;border:1px solid rgba(39,30,24,.35);border-radius:50%;vertical-align:0}
.st{font:700 11px/1.6 var(--mono);text-transform:uppercase;letter-spacing:.04em;white-space:nowrap}
.st.verified{color:var(--ship)}.st.failed{color:var(--stop)}.st.after_intervention,.st.partial{color:var(--help)}
.st.untested,.st.not_testable{color:var(--unsure)}
.domain{margin-bottom:22px}
.domain h3{font:600 18px/1.25 var(--sans);letter-spacing:-.02em;margin:0 0 10px}
col.k1{width:38%}col.k2{width:16%}col.k3{width:46%}
td p.none{margin:0 0 4px}
.attempts li{font-size:13px;margin-top:2px}.attempts li:first-child{margin-top:0}
.attempts small{font:11.5px var(--mono);color:var(--quiet)}
.gaps li{display:grid;grid-template-columns:110px 1fr;gap:12px}
@media (max-width:760px){
  .figures.six{grid-template-columns:1fr 1fr}
  .gaps li{grid-template-columns:1fr;gap:0}
}
`;

const pct = (n: number, coverage: CoverageModel["coverage"], bad = false) =>
  `${percent(n, coverage.summary, bad)} %`;

function titleBlock(model: CoverageModel): Html {
  const { map, rehearsals, summary } = model.coverage;
  const revision = map.revision ?? [...new Set(rehearsals.map((r) => r.revision))].join(" · ");
  return html`<header class="titleblock"><div class="brand">${trusted(LOGO_MARK)}<strong>Paperfolk</strong><span>Coverage map</span></div>
<dl><div><dt>Product</dt><dd>${map.product}</dd></div><div><dt>Revision</dt><dd>${revision}</dd></div><div><dt>Rehearsals</dt><dd>${rehearsals.length}</dd></div><div><dt>Capabilities</dt><dd>${summary.total}</dd></div></dl></header>`;
}

function headline(model: CoverageModel): string {
  const { summary } = model.coverage;
  const c = model.coverage;
  if (summary.applicable === 0)
    return "No capability in the map can be rehearsed in this environment";
  return `${pct(summary.covered, c)} of the product covered; ${pct(summary.byState.verified, c)} verified`;
}

const STATE_ORDER: ReadonlyArray<CapabilityState> = [
  "verified",
  "after_intervention",
  "partial",
  "failed",
  "untested",
  "not_testable",
];

function summarySection(model: CoverageModel): Html {
  const c = model.coverage;
  const { byState, applicable, covered } = c.summary;
  const segments = STATE_ORDER.filter((s) => s !== "not_testable" && byState[s] > 0).map(
    (s) => html`<span class="s-${s}" style="flex-grow:${byState[s]}"></span>`,
  );
  const figures = STATE_ORDER.map(
    (s) => html`<div><dt><i class="s-${s}"></i>${STATE_LABEL[s]}</dt><dd>${byState[s]}</dd></div>`,
  );
  const n = byState.failed;
  const failed = `${n} failed (${pct(n, c, true)})`;
  return html`<section class="verdict"><p class="kicker"><span>Coverage · ${covered} of ${applicable} testable capabilities attempted · ${failed}</span></p>
<h1>${headline(model)}</h1>
<p class="lead">Covered means attempted at least once, with evidence that passes <code>paperfolk check</code>. A failure counts as covered, never as passed. Capabilities that are not testable stay out of the percentages.</p>
<div class="bar" role="img" aria-label="${covered} of ${applicable} capabilities covered">${segments}</div>
<dl class="figures six">${figures}</dl>${pending(model)}${notices(model)}</section>`;
}

function pending(model: CoverageModel): Html {
  const open = gaps(model.coverage.capabilities);
  if (open.length === 0) {
    return html`<section class="first"><h2>Open gaps</h2><p class="none">Every testable capability has been attempted and none has failed.</p></section>`;
  }
  const rows = open.map(
    (c) =>
      html`<li><span class="st ${c.state}">${STATE_LABEL[c.state]}</span><span><strong>${c.capability.title}</strong><small>${c.capability.id} · ${c.capability.domain}${c.capability.critical ? " · critical" : ""}</small></span></li>`,
  );
  return html`<section class="first gaps"><h2>Open gaps · ${open.length}</h2><ol>${rows}</ol></section>`;
}

function notices(model: CoverageModel): Html {
  const list = model.coverage.notices;
  if (list.length === 0) return EMPTY;
  return html`<div class="notices"><strong>Notices</strong><ul>${list.map((a) => html`<li>${a}</li>`)}</ul></div>`;
}

function attempts(c: CapabilityCoverage, model: CoverageModel): Html {
  const reason = c.state === "not_testable" ? c.capability.untestable_reason : undefined;
  const why =
    reason !== undefined
      ? html`<p class="none">${reason}</p>`
      : c.attempts.length === 0
        ? html`<p class="none">No rehearsal has touched it yet.</p>`
        : EMPTY;
  if (c.attempts.length === 0) return why;
  const reports = new Map(model.coverage.rehearsals.map((r) => [r.name, r.report]));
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

function domains(model: CoverageModel): Html {
  const names = [...new Set(model.coverage.capabilities.map((c) => c.capability.domain))];
  return html`${names.map((domain) => {
    const rows = model.coverage.capabilities
      .filter((c) => c.capability.domain === domain)
      .map((c) => {
        const crit = c.capability.critical ? html` <span class="crit">· critical</span>` : EMPTY;
        const conflict = c.conflict ? html`<span class="tag">CONFLICT</span>` : EMPTY;
        return html`<tr><th scope="row">${c.capability.title}${crit}<small>${c.capability.id}</small></th><td data-l="State"><span class="st ${c.state}">${STATE_LABEL[c.state]}</span>${conflict}</td><td data-l="Promises that test it">${attempts(c, model)}</td></tr>`;
      });
    return html`<section class="domain"><h3>${domain}</h3><div class="tablewrap"><table><colgroup><col class="k1"><col class="k2"><col class="k3"></colgroup>
<thead><tr><th scope="col">Capability</th><th scope="col">State</th><th scope="col">Promises that test it</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  })}`;
}

export function renderCoverage(model: CoverageModel): string {
  const name = model.coverage.map.product;
  const count = model.coverage.rehearsals.length;
  const page = html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="no-referrer"><title>Coverage map · ${name}</title><style>${trusted(REPORT_CSS + COVERAGE_CSS)}</style></head>
<body><div class="page">${titleBlock(model)}<main>${summarySection(model)}<h2 class="sec" id="capabilities">By domain</h2>${domains(model)}</main><footer class="foot"><p>Generated by Paperfolk ${model.version} with paperfolk coverage from map.yaml and ${count} ${count === 1 ? "intact report" : "intact reports"}.</p><p>Covering a capability means having attempted it with one customer and one piece of evidence; it does not certify every combination of role, device and data.</p></footer></div></body></html>
`;
  return page.html;
}
