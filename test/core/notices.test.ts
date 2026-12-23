import { describe, expect, it } from "vitest";
import { EMPTY, html, publicText, reportLink } from "../../src/core/html.js";
import { repoNotices } from "../../src/core/integrity.js";
import { conciseNote, runNotices } from "../../src/core/notices.js";
import { documentPage, notices, revisionLabel } from "../../src/core/report-frame.js";

const revision = `checkout@${"a".repeat(40)} mobile@${"b".repeat(40)} reports@abc1234`;
const repo = "product.repo (/home/operator/dev/export)";
const exported = repoNotices(repo, revision, { git: false });

describe("public report diagnostics", () => {
  it("counts each run once even across multiple checkouts and repeated sides", () => {
    const runs = ["A", "B", "C", "D", "A"].map((name) => ({
      name,
      notices: [...exported, ...repoNotices("product.repos.web", name, { git: false })],
    }));
    expect(runNotices(runs)).toEqual(["4 runs: repository is not a git checkout"]);
    const closed = notices([...exported, ...exported]).html;
    expect(closed).toContain(
      '<details class="notices"><summary>Integrity &amp; environment notes (1)',
    );
    expect(closed).not.toMatch(/operator|checkout@/);
    expect(notices([])).toBe(EMPTY);
  });

  it("keeps environment changes distinct from actual integrity alerts", () => {
    const state = { git: true, dirty: 2, head: "c".repeat(40) } as const;
    const notes = [
      ...repoNotices(repo, revision, state),
      ...repoNotices(repo, "release", state),
      ...repoNotices(repo, "release", { git: false, noBinary: true }),
      `the rehearsals are not of the same revision (${revision})`,
      `map.yaml is for ${revision} and some rehearsals are of another revision`,
    ];
    expect(new Set(notes.map(conciseNote))).toEqual(
      new Set([
        "checkout differs from the rehearsed revision; cited lines may have changed",
        "repository has 2 files with uncommitted changes",
        "the revision names no commit to check",
        "git is not installed",
        "the rehearsals span multiple revisions",
        "some rehearsals differ from the map revision",
      ]),
    );
    expect(notices(notes).html).not.toMatch(/ open|operator|checkout@/);
    for (const alert of [
      "re-sealed before the first snapshot",
      "a: hash mismatch",
      "after: tampered files",
    ]) {
      const page = notices([...notes, alert]).html;
      expect(page).toContain('<details class="notices" open>');
      expect(page.indexOf(alert)).toBeLessThan(page.indexOf("Environment notes"));
    }
  });
});

describe("portable metadata", () => {
  it("removes local paths from prose without rewriting relative references", () => {
    const page = html`<p>${String.raw`see /home/owner/app or C:\Users\owner\app, \\server\owner\app or file:///Users/owner/work.`}</p>`;
    expect(page.html).not.toMatch(/owner|server/);
    expect(publicText("../wave/report.html · src/web/a.ts:3")).toBe(
      "../wave/report.html · src/web/a.ts:3",
    );
  });

  it("preserves routes, endpoints, closing brackets and sentence punctuation", () => {
    const routes = "Go to /settings/team and POST /api/v1/orders";
    expect(publicText(routes)).toBe(routes);
    expect(publicText("[/home/alice/repo/file.ts] and {/Users/bob/app}.")).toBe(
      "[[local path]] and {[local path]}.",
    );
    expect(publicText("See /var/tmp/session.json. Try /workspaces/demo?!")).toBe(
      "See [local path]. Try [local path]?!",
    );
    expect(publicText("**/home/alice/x.png**, _/tmp/a_b.log_. ~~**/Users/bob/c**~~")).toBe(
      "**[local path]**, _[local path]_. ~~**[local path]**~~",
    );
    const kept = "**/settings/team** _/api/v1/orders_ src/**/home/page.ts";
    expect(publicText(kept)).toBe(kept);
  });

  it("never displays a home directory reached through parent segments", () => {
    const name = "../../home/alice/runs/stock";
    expect(reportLink(name, "stock/report.html").html).toBe(
      '<a href="stock/report.html">stock</a>',
    );
    expect(reportLink(name, `${name}/report.html`).html).toBe("stock");
    expect(runNotices([{ name, notices: ["check this run"] }])).toEqual(["stock: check this run"]);
    expect(publicText(`before: ${name}: check this run`)).toBe(
      "before: [local path]: check this run",
    );
  });

  it("puts readable revision labels in the mast and full metadata only in the footer", () => {
    expect(revisionLabel("main@1234567890abcdef")).toBe("main@1234567");
    expect(revisionLabel(`${revision} → changed`)).toBe("Before → After");
    expect(revisionLabel(`${revision} · changed`)).toBe("Mixed revisions");
    expect(revisionLabel("a lengthy branch description")).toMatch(/…$/);
    const page = documentPage({
      title: "Launch Report",
      file: "report.html",
      product: "Demo",
      revision,
      content: EMPTY,
      footer: EMPTY,
    });
    expect(page).toContain("<dd>3 commits</dd>");
    expect(page.indexOf(revision)).toBeGreaterThan(page.indexOf("<footer"));
  });
});
