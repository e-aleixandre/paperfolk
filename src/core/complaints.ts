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
const ITEM = /^(\d+)\.(?:\s+(.*))?$/;
const NESTED_NUMBER = /^\s+\d+[.)](?:\s|$)/;
// A code fence, also when it opens on the line of a list item. Backticks
// after the opening ones make it inline code instead.
const FENCE = /^\s*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}(?!.*`)|~{3,})/;

const bad = (line: number | null, message: string): Parsed => ({ ok: false, line, message });

/** Which lines are inside a code block, and the line of a block that never closes. */
function codeBlocks(lines: ReadonlyArray<string>): { inside: boolean[]; open: number | null } {
  const inside: boolean[] = [];
  let mark = "";
  let open = 0;
  for (const [index, line] of lines.entries()) {
    inside.push(mark !== "");
    const text = line.trim();
    if (mark === "") {
      mark = FENCE.exec(line)?.[1] ?? "";
      open = index + 1;
    } else if (text.startsWith(mark) && text === mark.charAt(0).repeat(text.length)) {
      mark = "";
    }
  }
  return { inside, open: mark === "" ? null : open };
}

type Line = { readonly text: string; readonly at: number; readonly code: boolean };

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
  const lines = diary.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const { inside, open } = codeBlocks(lines);
  if (open !== null) return bad(open, "opens a code block that is never closed: close it");
  const headings = lines.flatMap((line, index) =>
    inside[index] !== true && line.trimEnd() === HEADING ? [index] : [],
  );
  const [start, again] = headings;
  if (start === undefined) {
    return bad(
      null,
      `has no "${HEADING}" section: ask that customer to add it at the end, with a numbered list or None`,
    );
  }
  if (again !== undefined) {
    return bad(again + 1, `repeats the "${HEADING}" section: keep only one`);
  }
  const rest = lines.map((text, index) => ({ text, at: index + 1, code: inside[index] === true }));
  const after = rest.slice(start + 1);
  const end = after.findIndex(({ text, code }) => !code && /^##?(?:\s|$)/.test(text));
  const body = after.slice(0, end < 0 ? undefined : end).filter(({ text }) => text.trim() !== "");
  if (body.length === 0) {
    return bad(
      start + 1,
      `the "${HEADING}" section is empty: ask that customer to list their complaints or write None`,
    );
  }
  if (body.length === 1 && body.every(({ text }) => /^none\.?\s*$/i.test(text))) {
    return { ok: true, complaints: [] };
  }
  return parseItems(body);
}

const MAX_QUOTE = 100;

// Text of a record on one line, with no terminal control codes or local paths.
const plain = (text: string): string => publicText(text.replace(/[\s\p{Cc}]+/gu, " ").trim());

// The secret guard reads line by line, so a credential wrapped over two lines
// only shows up once they are joined.
function quote(complaint: Complaint): string {
  const text = plain(complaint.parts.join(" "));
  if (secretKinds(text).length > 0) return "text withheld: it looks like a credential";
  const chars = Array.from(text);
  return `“${chars.length > MAX_QUOTE ? `${chars.slice(0, MAX_QUOTE).join("").trimEnd()}…` : text}”`;
}

const nameOf = (file: string): string => file.slice("diaries/".length, -".md".length);

// "C1-day2", or "C1-day2-waiter" when a sheet has several customers.
const isDiaryOf = (sheet: string, file: string): boolean => {
  const prefix = `diaries/${sheet}-day`;
  return file.startsWith(prefix) && /^\d+(?:-[^/]+)?\.md$/.test(file.slice(prefix.length));
};

function readDiaries(files: ReadonlyArray<DiaryFile>, problems: Problem[]) {
  const diaries = new Map<string, Parsed>();
  for (const { file, text } of files) {
    if (!file.endsWith(".md")) {
      if (file.slice(file.lastIndexOf("/") + 1).startsWith(".")) continue;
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
      const cites = `cites complaint ${plain(ref)}, but`;
      if (diary === undefined) {
        problems.push({ where, message: `${cites} diaries/${plain(name)}.md does not exist` });
      } else if (diary.ok && Number(ref.slice(at + 1)) > diary.complaints.length) {
        const listed = diary.complaints.length;
        problems.push({ where, message: `${cites} that diary lists only ${listed}` });
      }
    }
  }
  return new Set(items.flatMap((item) => item.refs));
}

export function checkComplaints(
  files: ReadonlyArray<DiaryFile>,
  sheets: ReadonlyArray<EvaluatedSheet>,
  report: Report,
): { readonly problems: ReadonlyArray<Problem>; readonly tally: ComplaintTally } {
  const problems: Problem[] = [];
  const diaries = readDiaries(files, problems);
  for (const { sheet, outcomes } of sheets) {
    if (outcomes.every((o) => o.record.state === "untested")) continue;
    if (files.some(({ file }) => isDiaryOf(sheet.id, file))) continue;
    problems.push({
      where: "diaries/",
      message: `sheet ${sheet.id} was rehearsed but has no diary: copy the one its customer wrote to diaries/${sheet.id}-day1.md`,
    });
  }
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
  return { problems, tally };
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
