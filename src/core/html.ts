// Safe HTML for the report, rescued from v1. Every value interpolated with
// html`` is escaped unless it is itself the result of html``, so text from
// the record (customer names, findings, paths) can only ever become text,
// never markup, attributes or script.

export type Html = { readonly html: string };

type Part = Html | string | number | ReadonlyArray<Html>;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/`/g, "&#96;");
}

function isHtml(part: Part): part is Html {
  return typeof part === "object" && !Array.isArray(part);
}

function render(part: Part): string {
  if (typeof part === "string") return escapeHtml(part);
  if (typeof part === "number") return escapeHtml(String(part));
  if (isHtml(part)) return part.html;
  return part.map((item) => item.html).join("");
}

export function html(strings: TemplateStringsArray, ...parts: ReadonlyArray<Part>): Html {
  let out = String(strings[0]);
  parts.forEach((part, index) => {
    out += render(part) + String(strings[index + 1]);
  });
  return { html: out };
}

export const EMPTY: Html = { html: "" };

/** Static markup authored here (the stylesheet), never data from the record. */
export const trusted = (markup: string): Html => ({ html: markup });

/**
 * Link from the report to a file of the rehearsal. `base` is the relative path
 * from the report's folder to the rehearsal folder; every segment is
 * percent-encoded, so no scheme (javascript:, data:) can ever be formed.
 */
export function hrefTo(base: string, path: string): string {
  const segments = [...base.split("/"), ...path.split("/")].filter((s) => s !== "" && s !== ".");
  return segments.map((s) => (s === ".." ? s : encodeURIComponent(s))).join("/");
}
