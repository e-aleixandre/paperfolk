import type { EvaluatedSheet } from "./check.js";
import type { Area, Report } from "./schemas.js";
import { type Origin, originOf } from "./worse.js";

// "What to fix first": the few things that decide the launch, worst first,
// so whoever reads only the top of the report still knows what to do.
// Order: what blocks a customer (do_not_ship), what leaves no basis to
// decide, then the conditions of a helped ship. The same title found in
// several customers is one item naming all of them, unless it is new for one
// and not for another.

export type Level = "do_not_ship" | "insufficient_evidence" | "ship_with_help";

export type Priority = {
  readonly level: Level;
  readonly title: string;
  readonly sheets: ReadonlyArray<string>;
  readonly area: Area | null;
  readonly promise: string | null;
  /** Null when there is nothing to compare: a condition, or a promise nobody tested. */
  readonly origin: Origin | null;
};

const LEVELS: ReadonlyArray<Level> = ["do_not_ship", "insufficient_evidence", "ship_with_help"];
const AREAS: ReadonlyArray<Area | null> = ["product", "offer", "delivery", null];

type Item = Omit<Priority, "sheets"> & { readonly sheet: string };

function itemsOf(evaluated: EvaluatedSheet, findings: Report["findings"]): Item[] {
  const sheet = evaluated.sheet.id;
  const out: Item[] = [];
  for (const { promise, record } of evaluated.outcomes) {
    if (!promise.critical) continue;
    const blocks =
      (record.state === "failed" && record.blocked_by !== "delivery") ||
      (record.state === "after_intervention" && record.intervention.type === "rescue");
    const noBasis =
      record.state === "untested" ||
      (record.state === "failed" && record.blocked_by === "delivery");
    if (!blocks && !noBasis) continue;
    const level: Level = blocks ? "do_not_ship" : "insufficient_evidence";
    const found = findings.filter(
      (f) => f.sheet === sheet && f.promise === promise.id && f.severity === "blocker",
    );
    const area =
      record.state === "failed"
        ? record.blocked_by
        : record.state === "after_intervention" && record.intervention.type === "rescue"
          ? record.intervention.blocked_by
          : null;
    const base = { level, sheet, promise: promise.id };
    if (found.length === 0) {
      const title = record.state === "untested" ? `Not tested: ${promise.text}` : promise.text;
      out.push({ ...base, title, area, origin: record.state === "untested" ? null : "unknown" });
    }
    for (const f of found) {
      out.push({ ...base, title: f.title, area: f.area, origin: originOf(f) });
    }
  }
  for (const condition of evaluated.computed.conditions) {
    out.push({
      level: "ship_with_help",
      sheet,
      title: condition,
      area: "delivery",
      promise: null,
      origin: null,
    });
  }
  return out;
}

const rank = (item: Item): number =>
  LEVELS.indexOf(item.level) * AREAS.length + AREAS.indexOf(item.area);

/** Every item that decides a launch, merged by title and sorted by severity. */
export function priorities(
  sheets: ReadonlyArray<EvaluatedSheet>,
  findings: Report["findings"],
): Priority[] {
  const items = sheets.flatMap((s) => itemsOf(s, findings));
  // Stable sort: within one level and area, the record's own order stays.
  const sorted = [...items].sort((a, b) => rank(a) - rank(b));
  const out: Array<Priority & { sheets: string[] }> = [];
  for (const item of sorted) {
    const twin = out.find(
      (p) => p.level === item.level && p.title === item.title && p.origin === item.origin,
    );
    if (twin === undefined) {
      const { sheet, ...rest } = item;
      out.push({ ...rest, sheets: [sheet] });
    } else if (!twin.sheets.includes(item.sheet)) {
      twin.sheets.push(item.sheet);
    }
  }
  return out;
}
