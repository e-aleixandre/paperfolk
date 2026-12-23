import { describe, expect, it } from "vitest";
import { checkReport } from "../../src/core/check.js";
import { escapeHtml, hrefTo, html } from "../../src/core/html.js";
import { headline, type ReportModel, renderReport, worst } from "../../src/core/report-html.js";
import type { Rehearsal, Sheet } from "../../src/core/schemas.js";

const rehearsal: Rehearsal = {
  version: 1,
  product: { name: "Comanda <b>", revision: "main@1", repo: "repo" },
  timezone: "Europe/Madrid",
  snapshot: {
    command: ["x"],
    timeout_seconds: 60,
    format: "json",
    read_only: true,
    read_only_how: "truly read-only",
    ignore_fields: [],
  },
  teardown: [],
};

const XSS = `<img src=x onerror="alert(1)">`;

const sheet: Sheet = {
  version: 1,
  id: "C1",
  customer: `Tavern ${XSS}`,
  profile: "preloaded",
  starting_point: "ready",
  roles: [{ role: "owner", device: "desktop" }],
  promises: [
    { id: "C1.a", text: `Group ${XSS}`, critical: true },
    { id: "C1.b", text: "Allergies", critical: true },
    { id: "C1.c", text: "Notifications", critical: false },
    { id: "C1.d", text: "Floor plan", critical: false },
    { id: "C1.e", text: "CRM", critical: false },
  ],
  day_1: ["x"],
  day_2: [],
};

const files = { "rehearsal.yaml": "a".repeat(64) };
const seal = { paperfolk_seal: 1, sealed_at: "2026-12-18T08:41:07.000Z", files };
const screenshot = { type: "screenshot", path: "screenshots/C1/14+group.png" };

const reportValue = {
  version: 1,
  sheets: [
    {
      id: "C1",
      summary: `Summary ${XSS}`,
      promises: [
        {
          id: "C1.a",
          state: "after_intervention",
          intervention: { type: "delivery_setup", description: "Fill in the phone number" },
          evidence: [screenshot],
        },
        { id: "C1.b", state: "verified", evidence: [screenshot] },
        { id: "C1.c", state: "untested", reason: "no channel" },
        {
          id: "C1.d",
          state: "after_intervention",
          intervention: { type: "rescue", description: "Support", blocked_by: "product" },
          evidence: [screenshot],
        },
        {
          id: "C1.e",
          state: "failed",
          blocked_by: "product",
          evidence: [
            { type: "code", ref: "web/src/crm/Guest.tsx:9" },
            { type: "snapshot", tag: "S_1", field: "accounts" },
            { type: "diff", from: "S_0", to: "S_1", change: "tables" },
          ],
        },
      ],
      fix: { product: [`Fix ${XSS}`], delivery: ["Phone"] },
    },
  ],
  findings: [
    {
      id: "H1",
      title: `Finding ${XSS}`,
      sheet: "C1",
      promise: "C1.a",
      area: "delivery",
      severity: "blocker",
      after_intervention: true,
      evidence: [
        screenshot,
        { type: "code", ref: "src/a.ts:1" },
        { type: "snapshot", tag: "S_1" },
        { type: "snapshot", tag: "S_1", field: "accounts" },
        { type: "diff", from: "S_0", to: "S_1" },
        { type: "diff", from: "S_0", to: "S_1", change: "tables" },
      ],
    },
    {
      id: "H2",
      title: "Another",
      sheet: "C1",
      area: "offer",
      severity: "friction",
      evidence: [screenshot],
    },
  ],
  dismissed: [
    { title: "Cookie", type: "environment_artifact", reason: "localhost" },
    { title: "Overlap", type: "false_positive", reason: "stuck together", sheet: "C1" },
  ],
  untested: [
    { text: "Offline", reason: "no network", sheet: "C1" },
    { text: "No-show", reason: "out of hours" },
  ],
};

function model(report: unknown = reportValue, history = false): ReportModel {
  const result = checkReport({
    rehearsal,
    sheets: [{ file: "sheets/c1.yaml", sheet }],
    seal: history ? { ...seal, history: [{ sealed_at: seal.sealed_at, files }] } : seal,
    manifest: files,
    report,
    probe: {
      image: () => true,
      codeLines: () => 10,
      snapshots: [
        {
          tag: "S_0",
          taken_at: seal.sealed_at,
          after_intervention: false,
          reader_sha256: {},
          data: { accounts: [], tables: 0 },
        },
        {
          tag: "S_1",
          taken_at: "2026-12-18T09:00:00.000Z",
          after_intervention: false,
          reader_sha256: {},
          data: { accounts: [], tables: 1 },
        },
      ],
      diffFile: () => true,
    },
    diaries: [],
  });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return {
    rehearsal,
    seal: result.seal,
    report: result.report,
    sheets: result.sheets,
    notices: result.notices,
    worse: result.worse,
    base: "../rehearsal",
    version: "2.0.0",
  };
}

describe("renderReport", () => {
  const page = renderReport(model(reportValue, true));

  it("escapes every value from the record", () => {
    expect(page).not.toContain("<img");
    expect(page).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(page).toContain("Comanda &lt;b&gt;");
  });

  it("is self-contained: strict CSP, no script, no remote resource", () => {
    expect(page).toContain('content="default-src &#39;none&#39;; img-src &#39;self&#39;');
    expect(page).not.toMatch(/<script|https?:\/\/|<link|@import|url\(/);
  });

  it("links evidence relative to the report and labels interventions", () => {
    expect(page).toContain('href="../rehearsal/screenshots/C1/14%2Bgroup.png"');
    expect(page).toContain('href="../rehearsal/snapshots/S_1.json">state S_1 · accounts');
    expect(page).toContain(
      'href="../rehearsal/snapshots/diff-S_0-S_1.txt">diff S_0 → S_1 · tables',
    );
    expect(page).toContain("<code>src/a.ts:1</code>");
    expect(page).toContain("AFTER INTERVENTION");
    expect(page).toContain("After setup");
    expect(page).toContain("Rescued");
    expect(page).toContain("Failed · product");
    expect(page).toContain(
      '<div class="ev"><code>Guest.tsx:9</code><a href="../rehearsal/snapshots/S_1.json">state S_1</a><a href="../rehearsal/snapshots/diff-S_0-S_1.txt">diff S_0 → S_1</a></div>',
    );
  });

  it("shows the computed verdict, its condition, the side sections and the seal", () => {
    expect(page).toContain('<span class="stamp ship_with_help">Ship with help</span>');
    expect(page).toContain("Delivery condition");
    expect(page).toContain("Ready to ship to 1 customer; 1 needs help with delivery");
    expect(page).toContain("Untested");
    expect(page).toContain("C1 · no channel");
    expect(page).toContain("Environment artifact — localhost");
    expect(page).toContain("False positive · C1 — stuck together");
    expect(page).toContain("2026-12-18 08:41 UTC");
    expect(page).toContain(
      "Integrity notices</strong><ul><li>re-sealed before the first snapshot</li>",
    );
    expect(page).toContain("SHA-256 seal of 1 file ");
  });

  it("is byte-for-byte deterministic", () => {
    expect(renderReport(model(reportValue, true))).toBe(page);
  });

  it("states empty sections instead of hiding them", () => {
    const bare = {
      version: 1,
      sheets: [
        {
          id: "C1",
          summary: "All good",
          promises: ["C1.a", "C1.b", "C1.c", "C1.d", "C1.e"].map((id) => ({
            id,
            state: "verified",
            evidence: [screenshot],
          })),
          written_verdict: "ship",
        },
      ],
    };
    const empty = renderReport(model(bare));
    expect(empty).toContain("The rehearsal confirmed no findings.");
    expect(empty).toContain("Nothing was dismissed.");
    expect(empty).toContain("The stage manager declared nothing untested.");
    expect(empty).toContain("Nothing to fix as far as the rehearsal went");
    expect(empty).toContain("Ready to ship to 1 customer, as far as the rehearsal went");
    expect(empty).not.toContain("Integrity notices");
  });
});

describe("blocked customer", () => {
  it("lists why it must not ship", () => {
    const blocked = structuredClone(reportValue);
    const promise = blocked.sheets[0]?.promises[1];
    if (promise === undefined) throw new Error("fixture");
    Object.assign(promise, { state: "failed", blocked_by: "offer" });
    const page = renderReport(model(blocked));
    expect(page).toContain(
      '<ul class="reasons"><li>&quot;Allergies&quot; (C1.b) failed: offer blocker</li></ul>',
    );
    expect(page).toContain("Do not ship to 1 of 1 customer yet");
  });
});

describe("headline", () => {
  it("answers with the worst verdict first", () => {
    expect(headline(["do_not_ship", "ship"])).toBe("Do not ship to 1 of 2 customers yet");
    expect(headline(["do_not_ship", "do_not_ship", "ship"])).toBe(
      "Do not ship to 2 of 3 customers yet",
    );
    expect(headline(["insufficient_evidence", "ship"])).toBe(
      "Not enough evidence to decide on 1 of 2 customers",
    );
    expect(headline(["ship_with_help", "ship_with_help"])).toBe(
      "Ready to ship to 2 customers; 2 need help with delivery",
    );
    expect(headline(["ship", "ship"])).toBe(
      "Ready to ship to 2 customers, as far as the rehearsal went",
    );
  });

  it("picks the worst verdict, defaulting to ship for an empty list", () => {
    expect(worst(["ship", "insufficient_evidence", "ship_with_help"])).toBe(
      "insufficient_evidence",
    );
    expect(worst([])).toBe("ship");
  });
});

describe("html helpers", () => {
  it("escapes text, numbers and keeps nested html", () => {
    expect(escapeHtml(`<a href='x'>&\`</a>`)).toBe(
      "&lt;a href=&#39;x&#39;&gt;&amp;&#96;&lt;/a&gt;",
    );
    expect(html`<p>${"<"}${1}${html`<b>${"&"}</b>`}${[html`<i></i>`]}</p>`.html).toBe(
      "<p>&lt;1<b>&amp;</b><i></i></p>",
    );
  });

  it("builds encoded relative links that can never form a scheme", () => {
    expect(hrefTo("", "screenshots/a b.png")).toBe("screenshots/a%20b.png");
    expect(hrefTo("../x/./", "a.png")).toBe("../x/a.png");
    expect(hrefTo("", "javascript:alert(1)")).toBe("javascript%3Aalert(1)");
  });
});

describe("portable evidence", () => {
  it("embeds previews for promises and findings and leaves non-image citations as text", () => {
    const uri =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScL1WQAAAABJRU5ErkJggg==";
    const images = new Map([[screenshot.path, uri]]);
    const page = renderReport({ ...model(), images });
    expect(page.split(`<img src="${uri}"`)).toHaveLength(6);
    expect(page).toContain('<details class="shot"><summary>');
    expect(page).toContain("<code>state S_1 · accounts</code>");
    expect(page).toContain("<code>diff S_0 → S_1 · tables</code>");
    expect(page).not.toContain('href="../');
    expect(page).toContain(
      "img-src &#39;self&#39; data:; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;",
    );
    expect(() => renderReport({ ...model(), images: new Map() })).toThrow(
      "Missing embedded screenshot",
    );
  });

  it("keeps the original CSP when there is no image to embed", () => {
    const input = model();
    const page = renderReport({
      ...input,
      sheets: [],
      report: { ...input.report, findings: [] },
      images: new Map(),
    });
    expect(page).toContain("img-src &#39;self&#39;;");
    expect(page).not.toContain("data:");
  });
});

describe("notes", () => {
  const uri =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScL1WQAAAABJRU5ErkJggg==";

  it("renders promise notes beside each promise without hiding them and screenshot notes in promises and findings", () => {
    const withNotes = structuredClone(reportValue);
    const promises = withNotes.sheets[0]?.promises;
    const finding = withNotes.findings[0];
    if (!promises || !finding) throw new Error("fixture");
    Object.assign(promises[0] ?? {}, { note: "Setup note on intervention" });
    Object.assign(promises[1] ?? {}, {
      note: "Verified on CSV only; PDF upload not exercised",
      evidence: [{ ...screenshot, note: "Promise screenshot caption" }],
    });
    Object.assign(promises[4] ?? {}, { note: "Failed note on blocker" });
    Object.assign(finding.evidence[0] ?? {}, { note: "Finding screenshot caption" });

    const plain = renderReport(model(withNotes));
    expect(plain).toContain(
      '<span>Allergies<small class="note">Verified on CSV only; PDF upload not exercised</small></span>',
    );
    expect(plain).toContain('<small class="note">Setup note on intervention</small>');
    expect(plain).toContain('<small class="note">Failed note on blocker</small>');
    expect(plain).toContain(
      '<span class="ev-shot"><a href="../rehearsal/screenshots/C1/14%2Bgroup.png">14+group.png</a><small class="ev-note">Promise screenshot caption</small></span>',
    );
    expect(plain).toContain(
      '<span class="ev-shot"><a href="../rehearsal/screenshots/C1/14%2Bgroup.png">screenshot screenshots/C1/14+group.png</a><small class="ev-note">Finding screenshot caption</small></span>',
    );

    const embedded = renderReport({
      ...model(withNotes),
      images: new Map([[screenshot.path, uri]]),
    });
    expect(embedded).toContain(
      `<span>14+group.png</span><small class="ev-note">Promise screenshot caption</small></summary></details>`,
    );
    expect(embedded).toContain(
      `<span>screenshot screenshots/C1/14+group.png</span><small class="ev-note">Finding screenshot caption</small></summary></details>`,
    );
    expect(embedded).toContain(
      '<small class="note">Verified on CSV only; PDF upload not exercised</small>',
    );
  });

  it("escapes HTML and redacts local filesystem paths in promise and screenshot notes", () => {
    const hostile = structuredClone(reportValue);
    const promise = hostile.sheets[0]?.promises[1];
    const finding = hostile.findings[0];
    if (!promise || !finding) throw new Error("fixture");
    Object.assign(promise, {
      note: `Caveat ${XSS} from /home/alice/private/rehearsal.log`,
      evidence: [{ ...screenshot, note: `Shot ${XSS} at /tmp/box-1/out.png` }],
    });
    Object.assign(finding.evidence[0] ?? {}, {
      note: `Finding ${XSS} at /Users/bob/run/a.png`,
    });

    const page = renderReport(model(hostile));
    expect(page).not.toContain("<img");
    expect(page).not.toContain("/home/alice");
    expect(page).not.toContain("/tmp/box-1");
    expect(page).not.toContain("/Users/bob");
    expect(page).toContain(
      "Caveat &lt;img src=x onerror=&quot;alert(1)&quot;&gt; from [local path]",
    );
    expect(page).toContain("Shot &lt;img src=x onerror=&quot;alert(1)&quot;&gt; at [local path]");
    expect(page).toContain(
      "Finding &lt;img src=x onerror=&quot;alert(1)&quot;&gt; at [local path]",
    );
  });

  it("emits no note markup for records without notes", () => {
    const plain = renderReport(model(reportValue));
    const body = plain.slice(plain.indexOf("<body>"));
    expect(body).not.toContain('class="note"');
    expect(body).not.toContain('class="ev-shot"');
    expect(body).not.toContain('class="ev-note"');
  });
});
