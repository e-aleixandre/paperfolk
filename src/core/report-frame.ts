import { EMPTY, type Html, html, publicText, trusted } from "./html.js";
import { shortHashes } from "./integrity.js";
import { conciseNote } from "./notices.js";
import { BRAND } from "./report-art.js";
import { REPORT_CSS } from "./report-css.js";

const CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

type Document = {
  title: "Launch Report" | "Coverage Map" | "Run Comparison";
  file: "report.html" | "coverage.html" | "compare.html";
  product: string;
  revision: string;
  content: Html;
  footer: Html;
  embedded?: boolean;
};

// Active seal drift blocks rendering altogether. A recorded re-seal, unlike
// a dirty checkout or mismatched revision, must be visible without a click.
const ALERT =
  /\b(?:re-?seal(?:ed|ing)?|tamper(?:ed|ing)?|(?:hash|checksum) mismatch|(?:changed|appeared|disappeared) after sealing)\b/i;

export function notices(lines: readonly string[]): Html {
  const unique = [...new Set(lines.map(conciseNote).map(publicText))];
  if (unique.length === 0) return EMPTY;
  const alerts = unique.filter((n) => ALERT.test(n));
  const routine = unique.filter((n) => !ALERT.test(n));
  const group = (title: string, notes: string[]) =>
    notes.length === 0
      ? EMPTY
      : html`<div><strong>${title}</strong><ul>${notes.map((n) => html`<li>${n}</li>`)}</ul></div>`;
  const open = alerts.length > 0 ? html` open` : EMPTY;
  return html`<details class="notices"${open}><summary>Integrity &amp; environment notes (${unique.length})</summary>
${group("Integrity notices", alerts)}${group("Environment notes", routine)}</details>`;
}

export function revisionLabel(revision: string): string {
  const short = shortHashes(publicText(revision));
  if (short.length <= 22) return short;
  if (short.includes(" → ")) return "Before → After";
  if (short.includes(" · ")) return "Mixed revisions";
  const commits = short.match(/\b[\da-f]{7}\b/gi);
  return commits && commits.length > 1 ? `${commits.length} commits` : `${short.slice(0, 19)}…`;
}

// The only trusted string is the stylesheet. All three renderers escape
// values at every level, including the metadata.
export function documentPage(doc: Document): string {
  const csp = doc.embedded ? CSP.replace("img-src 'self'", "img-src 'self' data:") : CSP;
  const label = revisionLabel(doc.revision);
  const full = label === doc.revision ? EMPTY : html`<p>Revision: <code>${doc.revision}</code></p>`;
  const page = html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer">
<title>${doc.title} · ${doc.product}</title><style>${trusted(REPORT_CSS)}</style></head>
<body><div class="page">
<header class="mast">${BRAND}<span class="filename">${doc.file}</span>
<dl class="meta"><div><dt>Product</dt><dd>${doc.product}</dd></div><div><dt>Revision</dt><dd>${label}</dd></div></dl>
<span class="clip" aria-hidden="true"></span></header>
<main>${doc.content}</main>
<footer class="foot"><div>${doc.footer}${full}</div><span class="barcode" aria-hidden="true"></span></footer>
</div></body></html>
`;
  return page.html;
}
