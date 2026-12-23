import type { EvaluatedSheet } from "./check.js";
import { publicText } from "./html.js";
import type { Problem } from "./issues.js";
import type { Report } from "./schemas.js";
import { secretKinds } from "./secrets.js";

// Every complaint a blind customer lists must end up in findings or
// dismissed. This proves that each one has a destination, not that the triage
// was right or that the customer listed everything.
//
// The format is strict on purpose: a line that could hide a complaint is an
// error with its line number, never a guess.

/** A file under diaries/, by its path inside the rehearsal folder. */
export type DiaryFile = { readonly file: string; readonly text: string };

export type ComplaintTally = {
  readonly total: number;
  /** Cited only in findings, only in dismissed, or in both. They add up to `total`. */
  readonly findings: number;
  readonly dismissed: number;
  readonly both: number;
  readonly diaries: number;
};

type Complaint = { readonly line: number; readonly parts: string[] };
type Parsed =
  | { readonly ok: true; readonly complaints: ReadonlyArray<Complaint> }
  | { readonly ok: false; readonly line: number | null; readonly message: string };

const HEADING = "## Complaints";
const ITEM = /^(\d+)\.(\s.*)?$/s;
const NESTED_NUMBER = /^\s+\d+[.)](?:\s|$)/;
// A code fence, also when it opens on the line of a list item.
const FENCE = /^\s*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}|~{3,})(.*)/;

const bad = (line: number | null, message: string): Parsed => ({ ok: false, line, message });

type Line = { readonly text: string; readonly at: number; readonly code: boolean };

function openingFence(line: string): string {
  const [, mark = "", rest = ""] = FENCE.exec(line) ?? [];
  // Backticks after the opening ones make it inline code instead.
  return mark.startsWith("`") && rest.includes("`") ? "" : mark;
}

/** The lines of a diary, and the number of one that opens a code block that never closes. */
function readLines(diary: string): { lines: Line[]; open: number | null } {
  const lines: Line[] = [];
  let mark = "";
  let open = 0;
  for (const text of diary.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const at = lines.length + 1;
    lines.push({ text, at, code: mark !== "" });
    const bare = text.trim();
    if (mark === "") {
      mark = openingFence(text);
      open = at;
    } else if (bare.startsWith(mark) && bare === mark.charAt(0).repeat(bare.length)) {
      mark = "";
    }
  }
  return { lines, open: mark === "" ? null : open };
}

function parseItems(body: ReadonlyArray<Line>): Parsed {
  const complaints: Complaint[] = [];
  for (const { text, at, code } of body) {
    const current = complaints.at(-1);
    if (current !== undefined && /^\s/.test(text)) {
      if (!code && NESTED_NUMBER.test(text)) {
        return bad(
          at,
          `a numbered line inside complaint ${complaints.length} cannot be cited: start it at the left margin as its own complaint, or use a bullet if it is only a detail`,
        );
      }
      current.parts.push(text);
      continue;
    }
    const item = code ? null : ITEM.exec(text);
    if (item === null) {
      return bad(
        at,
        `is not part of the list of complaints: start each complaint at the left margin with its number ("1. …") and indent its other lines, or write only None`,
      );
    }
    const expected = complaints.length + 1;
    if (Number(item[1]) !== expected) {
      return bad(
        at,
        `complaint number ${item[1]} should be ${expected}: number them 1, 2, 3… with no repeats or gaps`,
      );
    }
    complaints.push({ line: at, parts: [item[2] ?? ""] });
  }
  const empty = complaints.find((c) => c.parts.every((part) => part.trim() === ""));
  if (empty !== undefined) {
    return bad(empty.line, `complaint ${complaints.indexOf(empty) + 1} has no text`);
  }
  return { ok: true, complaints };
}

/** The complaints listed in a diary, or the first reason they cannot be read. */
export function parseComplaints(diary: string): Parsed {
  const { lines, open } = readLines(diary);
  if (open !== null) return bad(open, "opens a code block that is never closed: close it");
  const start = lines.findIndex(({ text, code }) => !code && text.trimEnd() === HEADING);
  if (start < 0) {
    return bad(
      null,
      `has no "${HEADING}" section: ask that customer to add it at the end, with a numbered list or None`,
    );
  }
  const body = lines.slice(start + 1).filter(({ text }) => text.trim() !== "");
  if (body.length === 0) {
    return bad(
      start + 1,
      `the "${HEADING}" section is empty: ask that customer to list their complaints or write None`,
    );
  }
  const later = body.find(({ text, code }) => !code && /^\s*#{1,6}(?:\s|$)/.test(text));
  if (later !== undefined) {
    return bad(
      later.at,
      `the "${HEADING}" section must be last: move any other section before it, or join this one to the list if it holds complaints`,
    );
  }
  if (body.length === 1 && body.every(({ text }) => /^none\.?\s*$/i.test(text))) {
    return { ok: true, complaints: [] };
  }
  return parseItems(body);
}

const MAX_QUOTE = 100;

// Text or file names of a record on one line, with nothing that acts on the
// terminal and no local paths. The secret guard reads line by line, so a
// credential wrapped over two lines only shows up once they are joined.
function plain(text: string): string {
  const flat = text
    .replace(/\p{Bidi_Control}+/gu, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();
  return secretKinds(flat).length > 0
    ? "text withheld: it looks like a credential"
    : publicText(flat);
}

function quote(complaint: Complaint): string {
  const text = plain(complaint.parts.join(" "));
  const short = Array.from(text).slice(0, MAX_QUOTE).join("").trimEnd();
  return `“${short}${short === text ? "" : "…"}”`;
}

const nameOf = (file: string): string => file.slice("diaries/".length, -".md".length);

// The day of "C1-day2.md", or of "C1-day2-waiter.md" when a sheet has several
// customers; -1 when the file is not a diary of that sheet.
function dayOf(id: string, file: string): number {
  const prefix = `diaries/${id}-day`;
  const rest = file.startsWith(prefix) ? file.slice(prefix.length) : "";
  return Number(/^(\d+)(?:-[^/]+)?\.md$/.exec(rest)?.[1] ?? -1);
}

/** Which sheet a diary belongs to. */
function owners(sheets: ReadonlyArray<EvaluatedSheet>): (file: string) => string | undefined {
  // Longest first: with sheets C1 and C1-day1, a file counts for one of them.
  const ids = sheets.map((s) => s.sheet.id).sort((a, b) => b.length - a.length);
  return (file) => ids.find((id) => dayOf(id, file) >= 0);
}

function checkDays(
  files: ReadonlyArray<DiaryFile>,
  sheets: ReadonlyArray<EvaluatedSheet>,
  problems: Problem[],
): string[] {
  const ownerOf = owners(sheets);
  return sheets.flatMap(({ sheet, outcomes }) => {
    if (outcomes.every((o) => o.record.state === "untested")) return [];
    const days = files
      .filter(({ file }) => ownerOf(file) === sheet.id)
      .map(({ file }) => dayOf(sheet.id, file));
    if (days.length === 0) {
      problems.push({
        where: "diaries/",
        message: `sheet ${sheet.id} was rehearsed but has no diary: copy the one its customer wrote to diaries/${sheet.id}-day1.md`,
      });
      return [];
    }
    // The act may not have taken place, so a missing day is not an error.
    return [sheet.day_1, sheet.day_2].flatMap((tasks, index) =>
      tasks.length === 0 || days.includes(index + 1)
        ? []
        : [
            `${sheet.id} has Day ${index + 1} tasks but no Day ${index + 1} diary: if that act took place, copy its diary before closing the rehearsal`,
          ],
    );
  });
}

function readDiaries(files: ReadonlyArray<DiaryFile>, problems: Problem[]) {
  const diaries = new Map<string, Parsed>();
  for (const { file, text } of files) {
    if (file.endsWith("/.gitkeep")) continue;
    if (!file.endsWith(".md")) {
      problems.push({
        where: file,
        message: "is not a .md file, so its complaints cannot be read: save the diary as .md",
      });
      continue;
    }
    const parsed = parseComplaints(text);
    diaries.set(nameOf(file), parsed);
    if (!parsed.ok) {
      const where = parsed.line === null ? file : `${file} line ${parsed.line}`;
      problems.push({ where, message: parsed.message });
    }
  }
  return diaries;
}

type Citing = { readonly where: string; readonly refs: ReadonlyArray<string> };

function checkRefs(
  items: ReadonlyArray<Citing>,
  diaries: ReadonlyMap<string, Parsed>,
  problems: Problem[],
): Set<string> {
  for (const { where, refs } of items) {
    for (const ref of refs) {
      const at = ref.lastIndexOf("#");
      const name = ref.slice(0, at);
      const diary = diaries.get(name);
      const cites = `cites complaint ${ref}, but`;
      if (diary === undefined) {
        problems.push({ where, message: `${cites} diaries/ has no file ${name}.md` });
      } else if (diary.ok && Number(ref.slice(at + 1)) > diary.complaints.length) {
        const listed = diary.complaints.length;
        problems.push({ where, message: `${cites} that diary lists only ${listed}` });
      }
    }
  }
  return new Set(items.flatMap((item) => item.refs));
}

// A finding shared by two customers is filed under one of them, so this can be
// right. But it is also how a serious complaint disappears into another
// customer's dismissal, so those go first.
function misfiled(sheets: ReadonlyArray<EvaluatedSheet>, report: Report): string[] {
  const ownerOf = owners(sheets);
  const items = [
    ...report.dismissed.map((item) => ({ ...item, dropped: true })),
    ...report.findings.map((item) => ({ ...item, dropped: false })),
  ];
  const refs = new Set(items.flatMap((item) => item.complaints ?? []));
  const found: string[] = [];
  const dismissed: string[] = [];
  for (const ref of refs) {
    const owner = ownerOf(`diaries/${ref.slice(0, ref.lastIndexOf("#"))}.md`);
    const citing = items.filter((item) => item.complaints?.includes(ref));
    if (owner === undefined) continue;
    if (citing.some(({ sheet }) => sheet === undefined || sheet === owner)) continue;
    const where = [...new Set(citing.map(({ sheet }) => sheet))].join(", ");
    if (citing.every((item) => item.dropped))
      dismissed.push(`${plain(ref)} (dismissed in ${where})`);
    else found.push(`${plain(ref)} (in ${where})`);
  }
  const elsewhere = [...dismissed, ...found];
  if (elsewhere.length === 0) return [];
  return [
    `complaints resolved only in another customer's sheet: ${elsewhere.join("; ")}. Check that each finding or dismissal answers what that customer wrote`,
  ];
}

export function checkComplaints(
  files: ReadonlyArray<DiaryFile>,
  sheets: ReadonlyArray<EvaluatedSheet>,
  report: Report,
): {
  readonly problems: ReadonlyArray<Problem>;
  readonly notices: ReadonlyArray<string>;
  readonly tally: ComplaintTally;
} {
  const problems: Problem[] = [];
  const diaries = readDiaries(files, problems);
  const notices = [...checkDays(files, sheets, problems), ...misfiled(sheets, report)];
  const inFindings = checkRefs(
    report.findings.map((f) => ({
      where: `report.json → findings[${f.id}]`,
      refs: f.complaints ?? [],
    })),
    diaries,
    problems,
  );
  const inDismissed = checkRefs(
    report.dismissed.map((d, i) => ({
      where: `report.json → dismissed[${i}]`,
      refs: d.complaints ?? [],
    })),
    diaries,
    problems,
  );
  const tally = { total: 0, findings: 0, dismissed: 0, both: 0, diaries: diaries.size };
  for (const [name, diary] of diaries) {
    if (!diary.ok) continue;
    diary.complaints.forEach((complaint, index) => {
      const ref = `${name}#${index + 1}`;
      const found = inFindings.has(ref);
      const dropped = inDismissed.has(ref);
      if (!found && !dropped) {
        problems.push({
          where: `diaries/${name}.md line ${complaint.line}`,
          message: `complaint ${ref} (${quote(complaint)}) is not resolved: confirm it in findings or give the reason in dismissed, and add "${ref}" to that item's complaints`,
        });
      }
      tally.total += 1;
      tally[found && dropped ? "both" : found ? "findings" : "dismissed"] += 1;
    });
  }
  // Lookups are done: file names and references are now only text to show.
  const shown = problems.map((p) => ({ where: plain(p.where), message: plain(p.message) }));
  return { problems: shown, notices, tally };
}

export const COMPLAINTS_NOT_CHECKED =
  "complaints in the diaries were not checked: this rehearsal was first sealed before Paperfolk 0.1.3";

/** One line for the terminal; a complaint cited in both lists counts once. */
export function complaintsLine(tally: ComplaintTally): string {
  const { total, findings, dismissed, both, diaries } = tally;
  if (total === 0)
    return `Complaints: none listed (${diaries} ${diaries === 1 ? "diary" : "diaries"})`;
  const shared = both > 0 ? `, ${both} in both` : "";
  return `Complaints: ${total} resolved (${findings} in findings, ${dismissed} dismissed${shared})`;
}
