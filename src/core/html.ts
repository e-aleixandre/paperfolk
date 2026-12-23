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

// Web routes are evidence, not disk paths. Only redact known filesystem
// roots, including relative paths that climb out through the machine root and
// paths inside Markdown emphasis.
const LOCAL_PATH =
  /(?<=(?:^|[\s([{:=<>"'`@])[*_~]{0,5})(?:file:\/\/\/|[a-z]:[/\\]|\\\\|(?:\/|(?:\.\.\/)+)(?:home|Users|private|var|tmp|opt|srv|etc|usr|root|mnt|Volumes|nix|run|workspaces?)\/)[^\s,;()\]}<>"'`]+(?<![.:!?…*_~])/gi;

export function publicText(text: string): string {
  return text.replace(LOCAL_PATH, "[local path]");
}

const MAX_QUOTE = 100;

/** Text of the record inside a sentence, cut when it is long. */
export function quoted(text: string): string {
  const short = Array.from(text).slice(0, MAX_QUOTE).join("").trimEnd();
  return `“${short}${short === text ? "" : "…"}”`;
}

/** A path relative to the output can still expose a user's home directory. */
export function runLabel(name: string): string {
  const path = name.replaceAll("\\", "/");
  return publicText(path) === path ? path : path.slice(path.lastIndexOf("/") + 1);
}

function render(part: Part): string {
  if (typeof part === "string") return escapeHtml(publicText(part));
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

/** Only link to reports the shell found current, never the source folder. */
export function reportLink(name: string, report: string | null): Html {
  const label = runLabel(name).replace(/^(?:\.\.\/)+/, "");
  return report === null || publicText(report) !== report
    ? html`${label}`
    : html`<a href="${hrefTo("", report)}">${label}</a>`;
}
