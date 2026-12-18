import { EMPTY, type Html, html, trusted } from "./html.js";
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
};

export function notices(label: string, lines: readonly string[]): Html {
  if (lines.length === 0) return EMPTY;
  return html`<aside class="notices"><strong>${label}</strong><ul>${lines.map((line) => html`<li>${line}</li>`)}</ul></aside>`;
}

// The only trusted string is the stylesheet. The two renderers pass markup
// through the same escaping template at every level, including the metadata.
export function documentPage(doc: Document): string {
  const page = html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="referrer" content="no-referrer">
<title>${doc.title} · ${doc.product}</title><style>${trusted(REPORT_CSS)}</style></head>
<body><div class="page">
<header class="mast">${BRAND}<span class="filename">${doc.file}</span>
<dl class="meta"><div><dt>Product</dt><dd>${doc.product}</dd></div><div><dt>Revision</dt><dd>${doc.revision}</dd></div></dl>
<span class="clip" aria-hidden="true"></span></header>
<main>${doc.content}</main>
<footer class="foot"><div>${doc.footer}</div><span class="barcode" aria-hidden="true"></span></footer>
</div></body></html>
`;
  return page.html;
}
