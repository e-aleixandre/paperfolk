import { describe, expect, it } from "vitest";
import { betsNotice, commitsIn, pendingMarkers, repoNotices } from "../../src/core/integrity.js";
import { conciseNote } from "../../src/core/notices.js";

describe("bets.md", () => {
  it("is optional, and a filled one says nothing", () => {
    expect(betsNotice(null)).toBe(null);
    expect(betsNotice("# Bets\n1. The export will fail.\n")).toBe(null);
  });

  it("warns when the template markers are still there", () => {
    const text = "Owner: <name> · <YYYY-MM-DD HH:MM>\n1. <promise> — <why>\n<name>";
    expect(pendingMarkers(text)).toEqual(["<name>", "<YYYY-MM-DD HH:MM>", "<promise>", "<why>"]);
    expect(betsNotice(text)).toBe(
      "bets.md still has 4 template markers (<name>, <YYYY-MM-DD HH:MM>, <promise>): fill it in or delete it before sealing; without bets the report cannot check them",
    );
    expect(betsNotice("<x>")).toContain("still has 1 template marker (<x>)");
    expect(pendingMarkers("See <https://a.b> and <mailto:x@y> <!-- note --> </b>")).toEqual([]);
  });
});

describe("product checkouts", () => {
  const head = "3f2a9c1d00000000000000000000000000000000";

  it("reads every commit named in the revision", () => {
    expect(commitsIn("backend@AB12CD3 web@ef45678 main")).toEqual(["ab12cd3", "ef45678"]);
    expect(commitsIn("main")).toEqual([]);
  });

  it("says nothing for a clean checkout at the rehearsed commit", () => {
    expect(repoNotices("product.repo", "main@3f2a9c1", { git: true, head, dirty: 0 })).toEqual([]);
  });

  it("warns about another commit, uncommitted files, an export or a revision without commit", () => {
    expect(repoNotices("web", "main@1234567", { git: true, head, dirty: 2 })).toEqual([
      "web is at 3f2a9c1, not at the rehearsed revision (main@1234567): the cited lines may not be the ones that run",
      "web has 2 files with uncommitted changes: the cited lines may not be those of main@1234567",
    ]);
    expect(repoNotices("web", "main", { git: true, head, dirty: 1 })).toEqual([
      'product.revision ("main") names no commit: cannot check that web (at 3f2a9c1) is what was rehearsed',
      "web has 1 file with uncommitted changes: the cited lines may not be those of main",
    ]);
    expect(repoNotices("web", "main@1", { git: false })).toEqual([
      "web: not a git checkout (an export made with git archive?); cannot check that its code is main@1",
    ]);
    expect(repoNotices("web", "main@1", { git: false, noBinary: true })).toEqual([
      "web: git is not installed; cannot check that its code is main@1",
    ]);
  });
});

describe("baseline checkouts", () => {
  const head = "3f2a9c1d00000000000000000000000000000000";
  const notes = (revision: string, dirty = 0) =>
    repoNotices("baseline.repo (../live)", revision, { git: true, head, dirty }, "baseline");

  it("are compared with the live revision, and the report says so without their path", () => {
    const all = [
      ...notes("main@1234567", 1),
      ...notes("main"),
      ...repoNotices("baseline.repo (../live)", "main", { git: false }, "baseline"),
    ];
    expect(all[0]).toContain("not at the live revision (main@1234567)");
    expect(all[2]).toBe(
      'baseline.revision ("main") names no commit: cannot check that baseline.repo (../live) (at 3f2a9c1) is what is live',
    );
    expect(all.map(conciseNote)).toEqual([
      "baseline checkout differs from the live revision; cited lines may have changed",
      "baseline repository has 1 file with uncommitted changes",
      "the baseline revision names no commit to check",
      "baseline repository is not a git checkout",
    ]);
  });
});
