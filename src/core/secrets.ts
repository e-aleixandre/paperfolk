import type { Problem } from "./issues.js";

// Secret guard: a report is meant to be shared, so `check` refuses to pass
// while credentials sit in report.json, the snapshots or the diaries. A
// finding names the file and the line to redact; the value is never echoed.

export type SecretHit = {
  readonly file: string;
  readonly line: number;
  readonly kind: string;
};

type Rule = { readonly kind: string; readonly re: RegExp };

// A prefix glued to other word characters ("task-…", "risk-…") is not a key.
const RULES: ReadonlyArray<Rule> = [
  { kind: "Bearer token", re: /\bBearer[ \t]+[A-Za-z0-9._-]{20,}/i },
  { kind: "API key (sk-)", re: /(?<![A-Za-z0-9_-])sk-[A-Za-z0-9_-]{20,}/ },
  { kind: "GitHub token (ghp_)", re: /(?<![A-Za-z0-9])ghp_[A-Za-z0-9]{20,}/ },
  { kind: "npm token (npm_)", re: /(?<![A-Za-z0-9])npm_[A-Za-z0-9]{20,}/ },
  { kind: "webhook secret (whsec_)", re: /(?<![A-Za-z0-9])whsec_[A-Za-z0-9]{16,}/ },
  { kind: "private key", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
];

/** Kinds of secret found in `text`, each once. */
export function secretKinds(text: string): string[] {
  return RULES.filter((rule) => rule.re.test(text)).map((rule) => rule.kind);
}

const QUOTED = /"(?:[^"\\]|\\.)*"/g;

// A JSON string may spell a secret with escapes ("\u0042earer …"), which the
// raw line does not show, so every quoted token on an escaped line is decoded.
function decodedTokens(line: string): string[] {
  if (!line.includes("\\")) return [];
  return Array.from(line.matchAll(QUOTED), (token) => {
    try {
      return JSON.parse(token[0]) as string;
    } catch {
      return "";
    }
  });
}

/** One hit per kind per line, in line order. */
export function scanText(text: string, file: string): SecretHit[] {
  return text.split("\n").flatMap((content, index) => {
    const kinds = new Set([content, ...decodedTokens(content)].flatMap(secretKinds));
    return Array.from(kinds, (kind) => ({ file, line: index + 1, kind }));
  });
}

const REDACT = "redact it before sharing report.html";

/** What to fix in one file: secrets by line, or a file that cannot be read as text. */
export function scanFile(raw: Buffer, file: string): Problem[] {
  if (raw.includes(0)) {
    return [{ where: file, message: "is not a text file, so it cannot be checked for secrets" }];
  }
  return scanText(raw.toString("utf8"), file).map((hit) => ({
    where: `${hit.file} line ${hit.line}`,
    message: `contains a ${hit.kind}: ${REDACT}`,
  }));
}

/** A file name that is itself a secret is reported without being shown or opened. */
export function nameProblems(rel: string): Problem[] {
  const folder = rel.includes("/") ? rel.slice(0, rel.indexOf("/") + 1) : "";
  return secretKinds(rel).map((kind) => ({
    where: `${folder}(name withheld)`,
    message: `the file name looks like a ${kind}: rename it, ${REDACT}`,
  }));
}
