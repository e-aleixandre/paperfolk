import type { EvaluatedSheet } from "./check.js";
import { findingsAgainst, untestedTwin } from "./coherence.js";
import { EMPTY, type Html, hrefTo, html } from "./html.js";
import { type Priority, priorities } from "./priorities.js";
import { portrait } from "./report-art.js";
import { documentPage, notices, revisionLabel } from "./report-frame.js";
import type {
  Area,
  Evidence,
  Finding,
  PromiseRecord,
  Rehearsal,
  Report,
  Seal,
  Verdict,
} from "./schemas.js";
import { VERDICTS } from "./schemas.js";
import { type Origin, originOf, WORSE_QUESTION, type Worse } from "./worse.js";

// report.html: one self-contained page per rehearsal. Same report, same bytes:
// the only date printed is the seal's, and nothing is fetched (strict CSP,
// no script, no remote fonts or images; the logo is inline SVG).

export type ReportModel = {
  readonly rehearsal: Rehearsal;
  readonly seal: Seal;
  readonly report: Report;
  readonly sheets: ReadonlyArray<EvaluatedSheet>;
  readonly notices: ReadonlyArray<string>;
  /** Null without a baseline: the page then says nothing about origins. */
  readonly worse: Worse | null;
  /** Relative path from the report's folder to the rehearsal folder ("" when the same). */
  readonly base: string;
  /** When set, the report travels alone; do not link to local evidence files. */
  readonly images?: ReadonlyMap<string, string>;
  readonly version: string;
};

export const VERDICT_LABEL: Readonly<Record<Verdict, string>> = {
  ship: "Ship",
  ship_with_help: "Ship with help",
  do_not_ship: "Do not ship",
  insufficient_evidence: "Insufficient evidence",
};

function stateLabel(record: PromiseRecord): string {
  switch (record.state) {
    case "verified":
      return "Verified";
    case "failed":
      return `Failed · ${record.blocked_by}`;
    case "after_intervention":
      return record.intervention.type === "rescue" ? "Rescued" : "After setup";
    case "untested":
      return "Untested";
  }
}

const AREA_LABEL: Readonly<Record<Area, string>> = {
  product: "Product",
  offer: "Offer",
  delivery: "Delivery",
};

const DISMISSED_LABEL = {
  environment_artifact: "Environment artifact",
  false_positive: "False positive",
  unconfirmed: "Unconfirmed",
} as const;

const ORIGIN_LABEL: Readonly<Record<Origin, string>> = {
  new: "New",
  existing: "Already live",
  unknown: "Not checked",
};

const originTag = (origin: Origin): Html =>
  html`<span class="origin ${origin}">${ORIGIN_LABEL[origin]}</span>`;

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** The headline answers the question of the rehearsal with the worst verdict first. */
export function headline(verdicts: ReadonlyArray<Verdict>): string {
  const total = verdicts.length;
  const n = (v: Verdict) => verdicts.filter((x) => x === v).length;
  const customers = `${total} ${plural(total, "customer", "customers")}`;
  if (n("do_not_ship") > 0) {
    const k = n("do_not_ship");
    return `Do not ship to ${k} of ${customers} yet`;
  }
  if (n("insufficient_evidence") > 0) {
    return `Not enough evidence to decide on ${n("insufficient_evidence")} of ${customers}`;
  }
  if (n("ship_with_help") > 0) {
    const k = n("ship_with_help");
    return `Ready to ship to ${customers}; ${k} ${plural(k, "needs", "need")} help with delivery`;
  }
  return `Ready to ship to ${customers}, as far as the rehearsal went`;
}

export function worst(verdicts: ReadonlyArray<Verdict>): Verdict {
  const order: ReadonlyArray<Verdict> = [
    "do_not_ship",
    "insufficient_evidence",
    "ship_with_help",
    "ship",
  ];
  return order.find((v) => verdicts.includes(v)) ?? "ship";
}

const basename = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

// Full labels in the findings list; short ones under each promise.
function evidenceLink(e: Evidence, { base, images }: ReportModel, short = false): Html {
  switch (e.type) {
    case "screenshot": {
      const label = short ? basename(e.path) : `screenshot ${e.path}`;
      const note = e.note === undefined ? EMPTY : html`<small class="ev-note">${e.note}</small>`;
      if (!images) {
        const link = html`<a href="${hrefTo(base, e.path)}">${label}</a>`;
        return e.note === undefined ? link : html`<span class="ev-shot">${link}${note}</span>`;
      }
      const src = images.get(e.path);
      if (!src) throw new Error(`Missing embedded screenshot: ${e.path}`);
      return html`<details class="shot"><summary><img src="${src}" alt="Screenshot: ${basename(e.path)}"><span>${label}</span>${note}</summary></details>`;
    }
    case "snapshot": {
      const label = e.field === undefined || short ? e.tag : `${e.tag} · ${e.field}`;
      if (images) return html`<code>state ${label}</code>`;
      return html`<a href="${hrefTo(base, `snapshots/${e.tag}.json`)}">state ${label}</a>`;
    }
    case "diff": {
      const label = `${e.from} → ${e.to}${e.change === undefined || short ? "" : ` · ${e.change}`}`;
      if (images) return html`<code>diff ${label}</code>`;
      return html`<a href="${hrefTo(base, `snapshots/diff-${e.from}-${e.to}.txt`)}">diff ${label}</a>`;
    }
    case "code":
      return html`<code>${short ? basename(e.ref) : e.ref}</code>`;
  }
}

const items = (list: ReadonlyArray<string>): Html[] => list.map((text) => html`<li>${text}</li>`);

// The reasons, worst level first: the first group is the one that decides.
function reasons(sheet: EvaluatedSheet): Html {
  const { blockers, insufficient, conditions } = sheet.computed;
  const group = (list: ReadonlyArray<string>, label: string): Html =>
    list.length === 0
      ? EMPTY
      : html`<p class="level">${label}</p><ul class="reasons">${items(list)}</ul>`;
  const cond =
    conditions.length === 0
      ? EMPTY
      : html`<div class="cond"><strong>Delivery condition</strong><ul>${items(conditions)}</ul></div>`;
  const insufficientLabel = blockers.length === 0 ? "Decides" : "Also, not enough evidence";
  return html`${group(blockers, "Decides")}${group(insufficient, insufficientLabel)}${cond}`;
}

function promises(sheet: EvaluatedSheet, model: ReportModel): Html {
  const rows = sheet.outcomes.map((outcome) => {
    const { promise, record } = outcome;
    const ev =
      record.state === "untested"
        ? EMPTY
        : html`<div class="ev">${record.evidence.map((e) => evidenceLink(e, model, true))}</div>`;
    const crit = promise.critical ? html`<span class="crit">Critical</span>` : EMPTY;
    const tag =
      record.state === "after_intervention"
        ? html`<span class="tag">AFTER INTERVENTION</span>`
        : EMPTY;
    const note =
      record.state !== "untested" && record.note !== undefined
        ? html`<small class="note">${record.note}</small>`
        : EMPTY;
    const against = findingsAgainst(sheet.sheet.id, outcome, model.report.findings).map(
      (f) => html`<small class="note against"><b>Finding</b> ${f.title}</small>`,
    );
    return html`<li><span class="pstate ${record.state}">${stateLabel(record)} ${crit}${tag}</span><span>${promise.text}${note}${against}</span>${ev}</li>`;
  });
  return html`<section class="ledger"><div class="rubric"><span>State</span><h3>Promises sold · ${sheet.sheet.id}</h3><span>Evidence</span></div>
<ul class="promises">${rows}</ul></section>`;
}

function fixes(sheet: EvaluatedSheet): Html {
  const areas = (["product", "offer", "delivery"] as const).filter(
    (area) => sheet.report.fix[area].length > 0,
  );
  if (areas.length === 0) {
    return html`<p class="none">Nothing to fix as far as the rehearsal went.</p>`;
  }
  const blocks = areas.map(
    (area) => html`<dt>${AREA_LABEL[area]}</dt><dd><ul>${items(sheet.report.fix[area])}</ul></dd>`,
  );
  return html`<dl class="fix">${blocks}</dl>`;
}

// The index is local to this document. Never turn a customer-supplied ID into
// a selector. Native radio buttons keep the list keyboard-accessible offline.
function customer(entry: EvaluatedSheet, model: ReportModel, index: number, active: number): Html {
  const { sheet, computed, outcomes } = entry;
  const count = outcomes.length;
  const selected = index === active ? html` checked` : EMPTY;
  return html`<div class="case">
<input type="radio" name="customer" id="case-${index}" aria-controls="file-${index}"${selected}>
<label class="person" for="case-${index}">${portrait(index)}
<span class="identity"><b>${sheet.customer}</b> <small>${sheet.id} · ${count} ${plural(count, "promise", "promises")}</small></span>
<span class="stamp ${computed.verdict}">${VERDICT_LABEL[computed.verdict]}</span></label>
<div class="file" id="file-${index}">
<section class="record"><div class="profile">${sheet.id} · ${sheet.profile}</div>
<h3>${sheet.customer}</h3><p>${entry.report.summary}</p>${reasons(entry)}
<div class="remedy"><h4>What to fix</h4>${fixes(entry)}</div></section>
${promises(entry, model)}</div></div>`;
}

function customers(model: ReportModel, selected: number): Html {
  const count = model.sheets.length;
  const rows = model.sheets.map((entry, i) => customer(entry, model, i, selected));
  return html`<section id="customers" aria-label="Customer verdicts">
<div class="cases" role="radiogroup" aria-labelledby="directory-title" style="--count:${count}">
<div class="rubric directory"><h2 id="directory-title">Customer</h2><span>Computed verdict</span></div>
${rows}<p class="hint">Select a customer to inspect the verdict.</p></div></section>`;
}

// How the finding compares with the live version, and what shows it.
function origin(h: Finding, model: ReportModel): Html {
  if (model.worse === null) return EMPTY;
  const tag = originTag(originOf(h));
  if (h.origin?.reason === undefined) return html`<div class="compared">${tag}</div>`;
  const ev = h.origin.type === "unknown" ? [] : h.origin.evidence;
  return html`<div class="compared">${tag}<span>${h.origin.reason}</span><div class="ev">${ev.map((e) => evidenceLink(e, model))}</div></div>`;
}

function finding(h: Finding, n: number, model: ReportModel): Html {
  const tag = h.after_intervention ? html`<span class="tag">AFTER INTERVENTION</span>` : EMPTY;
  const ev = h.evidence.map((e) => evidenceLink(e, model));
  return html`<li><span class="num">${n}</span><div><strong>${h.title}</strong><span class="sub">${h.sheet} · ${AREA_LABEL[h.area]}${h.promise === undefined ? "" : ` · ${h.promise}`}</span>${tag}<div class="ev">${ev}</div>${origin(h, model)}</div></li>`;
}

// Blocking findings stay in view; frictions fold away under a native
// <details>, so the page stays short without any script.
function findings(model: ReportModel): Html {
  // What the change broke comes first; without a baseline the order stays.
  const isNew = (h: Finding): number => (originOf(h) === "new" ? 0 : 1);
  const list = [...model.report.findings].sort((a, b) => isNew(a) - isNew(b));
  if (list.length === 0) {
    return html`<h2 class="sec" id="findings">Confirmed findings</h2><p class="empty">The rehearsal confirmed no findings.</p>`;
  }
  const blockers = list.filter((h) => h.severity === "blocker");
  const frictions = list.filter((h) => h.severity === "friction");
  const shown = blockers.map((h, i) => finding(h, i + 1, model));
  const folded = frictions.map((h, i) => finding(h, blockers.length + i + 1, model));
  const top =
    blockers.length === 0
      ? html`<p class="empty">No finding blocks a promise.</p>`
      : html`<ol class="findings">${shown}</ol>`;
  const added = frictions.filter((h) => originOf(h) === "new").length;
  const fresh = added === 0 ? "" : ` · ${added} new`;
  const rest =
    frictions.length === 0
      ? EMPTY
      : html`<details class="folded"><summary>${frictions.length} ${plural(frictions.length, "friction", "frictions")} (they cost effort, but the promise is kept)${fresh}</summary><ol class="findings">${folded}</ol></details>`;
  return html`<h2 class="sec" id="findings">Confirmed findings · ${blockers.length} ${plural(blockers.length, "blocker", "blockers")}</h2>${top}${rest}`;
}

function dismissed(model: ReportModel): Html {
  const list = model.report.dismissed;
  if (list.length === 0) {
    return html`<section><h2 class="sec" id="dismissed">Dismissed</h2><p class="empty">Nothing was dismissed.</p></section>`;
  }
  const body = html`<ul class="list">${list.map((d) => html`<li><strong>${d.title}</strong><small>${DISMISSED_LABEL[d.type]}${d.sheet === undefined ? "" : ` · ${d.sheet}`} — ${d.reason}</small></li>`)}</ul>`;
  return html`<section><h2 class="sec" id="dismissed">Dismissed</h2><details class="folded"><summary>${list.length} dismissed ${plural(list.length, "candidate", "candidates")} (they do not raise the verdict)</summary>${body}</details></section>`;
}

function untested(model: ReportModel): Html {
  const fromPromises = model.sheets.flatMap((entry) =>
    entry.outcomes.flatMap(({ promise, record }) =>
      record.state === "untested"
        ? [{ text: promise.text, reason: record.reason, sheet: entry.sheet.id }]
        : [],
    ),
  );
  const extra = model.report.untested.filter((n) => untestedTwin(n, model.sheets) === undefined);
  const list = [...fromPromises, ...extra];
  const body =
    list.length === 0
      ? html`<p class="empty">The stage manager declared nothing untested. A rehearsal never covers everything: whatever is not in the sheets has not been tried.</p>`
      : html`<ul class="list untested-list">${list.map((n) => html`<li><strong>${n.text}</strong><small>${n.sheet === undefined ? "" : `${n.sheet} · `}${n.reason}</small></li>`)}</ul>`;
  return html`<section><h2 class="sec" id="untested">Untested</h2>${body}</section>`;
}

const LEVEL_LABEL: Readonly<Record<Priority["level"], string>> = {
  do_not_ship: "Blocks",
  insufficient_evidence: "Insufficient evidence",
  ship_with_help: "At delivery",
};

const MAX_PRIORITIES = 5;

function first(model: ReportModel): Html {
  const all = priorities(model.sheets, model.report.findings);
  if (all.length === 0) {
    return html`<section class="first" aria-labelledby="first"><h2 id="first">Fix first</h2><p class="none">Nothing blocks shipping as far as the rehearsal went.</p></section>`;
  }
  const rows = all.slice(0, MAX_PRIORITIES).map((p) => {
    const where = [p.sheets.join(", "), p.area === null ? "" : AREA_LABEL[p.area], p.promise ?? ""]
      .filter((part) => part !== "")
      .join(" · ");
    const tag = model.worse === null || p.origin === null ? EMPTY : originTag(p.origin);
    return html`<li><span class="lvl ${p.level}">${LEVEL_LABEL[p.level]}</span><span><strong>${p.title}</strong><small>${where}${tag}</small></span></li>`;
  });
  const more = all.length - MAX_PRIORITIES;
  const tail =
    more > 0
      ? html`<p class="more">And ${more} more in <a href="#customers">the customer files</a>.</p>`
      : EMPTY;
  return html`<section class="first" aria-labelledby="first"><h2 id="first">Fix first</h2><ol>${rows}</ol>${tail}</section>`;
}

// Two questions, two answers: a change may break nothing and still not deliver
// what was promised, and whoever deploys has to tell them apart.
function answers(worse: Worse, verdicts: Verdict[], overall: Verdict): Html {
  const live = `Live version: ${revisionLabel(worse.baseline)}.`;
  const details = [...worse.details, live];
  return html`<div class="answers">
<section class="${worse.answer}"><h2>${WORSE_QUESTION}</h2><p class="answer">${worse.headline}</p><p>${details.join(" ")}</p></section>
<section class="${overall}"><h2>Does it deliver what was promised?</h2><p class="answer">${headline(verdicts)}</p></section>
</div>`;
}

function summary(model: ReportModel, verdicts: Verdict[], overall: Verdict): Html {
  const sealed = `${model.seal.sealed_at.slice(0, 16).replace("T", " ")} UTC`;
  const figures = VERDICTS.map(
    (v) =>
      html`<div class="${v}"><dt>${VERDICT_LABEL[v]}</dt><dd>${verdicts.filter((x) => x === v).length}</dd></div>`,
  );
  const { worse } = model;
  const lead = worse === null ? html`<p class="lead">${headline(verdicts)}</p>` : EMPTY;
  const large =
    worse === null
      ? html`<span class="stamp large ${overall}">${VERDICT_LABEL[overall]}</span>`
      : EMPTY;
  const both = worse === null ? EMPTY : html`${answers(worse, verdicts, overall)}\n`;
  return html`<section class="overview">
<div class="heading"><div><div class="kicker">${verdicts.length} ${plural(verdicts.length, "customer", "customers")} · Computed verdict</div><h1>Launch Report</h1>${lead}</div>
<div class="seal">${large}<span><b>Sealed</b> ${sealed}</span></div></div>
${both}<dl class="figures verdicts">${figures}</dl>
</section>${first(model)}${notices(model.notices)}`;
}

function footer(model: ReportModel): Html {
  const files = Object.keys(model.seal.files).length;
  const baseline = model.worse?.baseline ?? "";
  const live =
    revisionLabel(baseline) === baseline
      ? EMPTY
      : html`<p>Live version: <code>${baseline}</code></p>`;
  return html`<p>Generated by Paperfolk ${model.version} from report.json. SHA-256 seal of ${files} ${plural(files, "file", "files")} intact at generation. Sealed inputs include the sheets, the plan and any bets.</p>
<p><code>paperfolk check</code> computes each verdict from the promises sold and their evidence. Untested work never counts as verified.</p>
<p>This run describes these customers in this environment. It does not predict the behavior of real people.</p>${live}`;
}

export function renderReport(model: ReportModel): string {
  const verdicts = model.sheets.map((entry) => entry.computed.verdict);
  const overall = worst(verdicts);
  return documentPage({
    title: "Launch Report",
    embedded: Boolean(model.images?.size),
    file: "report.html",
    product: model.rehearsal.product.name,
    revision: model.rehearsal.product.revision,
    content: html`${summary(model, verdicts, overall)}${customers(model, verdicts.indexOf(overall))}
<section class="block">${findings(model)}</section><div class="pair">${untested(model)}${dismissed(model)}</div>`,
    footer: footer(model),
  });
}
