import { z } from "zod";
import { pathError } from "./snapshot-path.js";

// Contracts of every file Paperfolk reads. They are strict on purpose: an
// unknown key is far more often a typo in a promise or an evidence than a
// new feature, and a typo must never silently weaken a verdict.

const Text = z.string().trim().min(1, "cannot be empty");

export const IdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/, 'use letters, digits, ".", "_" or "-", no spaces');

// A path inside the rehearsal folder (or the product repo): relative, forward
// slashes, and every segment starts with a letter, digit or "_", so "." and
// ".." can never appear and the path cannot leave its root.
const SEGMENT = "[A-Za-z0-9_][A-Za-z0-9_.@+-]*";
export const RELATIVE_PATH = new RegExp(`^${SEGMENT}(?:/${SEGMENT})*$`);
export const RelativePathSchema = z
  .string()
  .regex(RELATIVE_PATH, 'relative path with no "..", no leading "/" and no spaces');

// No "-" in tags, so diff-<from>-<to> file names can never collide.
export const SnapshotTagSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_]{0,47}$/, 'tag like S_0, S_1, S_1b or S_2 (no "-")');

export const CODE_REF = new RegExp(
  `^(${SEGMENT}(?:/${SEGMENT})*):([1-9][0-9]*)(?:-([1-9][0-9]*))?$`,
);
const CodeRefSchema = z.string().regex(CODE_REF, 'use "path/to/file.ts:line" or "…:start-end"');

// Name of a repository in product.repos: the first segment of a code path.
const REPO_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/;

// Local checkouts of a revision, so code evidence can be checked.
const Checkouts = {
  repo: Text.optional(),
  // Several checkouts (backend, web…): "backend/src/x.ts:12" resolves
  // against repos.backend.
  repos: z.record(z.string(), Text).optional(),
};
export type Checkouts = {
  readonly repo?: string | undefined;
  readonly repos?: Readonly<Record<string, string>> | undefined;
};
/** Which revision a checkout is of: the one rehearsed, or the one live today. */
export type Side = "product" | "baseline";

const checkoutRules =
  (side: Side) =>
  ({ repo, repos }: Checkouts, ctx: z.RefinementCtx): void => {
    if (repos === undefined) return;
    const names = Object.keys(repos);
    const refuse = (message: string) => ctx.addIssue({ code: "custom", path: ["repos"], message });
    if (!names.every((name) => REPO_NAME.test(name))) {
      refuse(`each ${side}.repos name is a single segment, with no "/" or spaces`);
    }
    if (repo !== undefined) refuse(`use ${side}.repo or ${side}.repos, not both`);
    if (names.length === 0) refuse(`${side}.repos needs at least one repository`);
  };

export const RehearsalSchema = z.strictObject({
  version: z.literal(1),
  product: z
    .strictObject({ name: Text, revision: Text, url: Text.optional(), ...Checkouts })
    .superRefine(checkoutRules("product")),
  // What is live today, when the rehearsal is of a change to it. It makes the
  // report answer whether the change makes anything worse.
  baseline: z
    .strictObject({ revision: Text, ...Checkouts })
    .superRefine(checkoutRules("baseline"))
    .optional(),
  timezone: Text,
  owner: Text.optional(),
  snapshot: z.strictObject({
    command: z.array(Text).min(1, "give the program and its arguments"),
    timeout_seconds: z.int().min(1).max(600).default(60),
    format: z.enum(["json", "text"]).default("json"),
    read_only: z.literal(true, "the state reader must be read-only (read_only: true)"),
    read_only_how: z.string().trim().min(10, "explain how read-only is guaranteed"),
    ignore_fields: z.array(Text).default(["captured_at"]),
    // Field shown next to an id in diffs: wines[id=7] (Napa Cabernet).
    label_field: Text.optional(),
  }),
  teardown: z.array(Text).default([]),
});
export type Rehearsal = z.infer<typeof RehearsalSchema>;

const SheetPromiseSchema = z.strictObject({
  id: IdSchema,
  text: Text,
  critical: z.boolean(),
  depends_on: Text.optional(),
  // The promise writes business state: screenshots alone cannot verify it.
  mutates_state: z.boolean().optional(),
  // Entry of map.yaml this promise covers.
  capability: IdSchema.optional(),
});
export type SheetPromise = z.infer<typeof SheetPromiseSchema>;

export const SheetSchema = z
  .strictObject({
    version: z.literal(1),
    id: IdSchema,
    customer: Text,
    profile: Text,
    starting_point: Text,
    // Where this customer's data lives in the snapshots: accounts[id=harbor-tavern].
    state_root: Text.superRefine((path, ctx) => {
      const message = pathError(path);
      if (message !== null) ctx.addIssue({ code: "custom", message });
    }).optional(),
    roles: z
      .array(
        z.strictObject({
          role: Text,
          device: z.enum(["desktop", "tablet", "mobile"]),
          viewport: z
            .string()
            .regex(/^[0-9]{3,4}x[0-9]{3,4}$/, "use WIDTHxHEIGHT, e.g. 390x844")
            .optional(),
        }),
      )
      .min(1),
    promises: z.array(SheetPromiseSchema).min(1, "declare at least one sold promise"),
    day_1: z.array(Text).min(1, "declare at least one Day 1 task"),
    day_2: z.array(Text).default([]),
  })
  .superRefine((sheet, ctx) => {
    const seen = new Set<string>();
    sheet.promises.forEach((promise, index) => {
      if (seen.has(promise.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["promises", index, "id"],
          message: `duplicate promise: ${promise.id}`,
        });
      }
      seen.add(promise.id);
    });
  });
export type Sheet = z.infer<typeof SheetSchema>;

const ScreenshotSchema = z.strictObject({
  type: z.literal("screenshot"),
  path: RelativePathSchema.regex(
    /^screenshots\/.+\.(?:png|jpe?g|webp|gif|svg)$/i,
    "a screenshot lives in screenshots/ and is an image (.png, .jpg, .jpeg, .webp, .gif or .svg)",
  ),
  note: Text.optional(),
});
const CodeSchema = z.strictObject({ type: z.literal("code"), ref: CodeRefSchema });

export const EvidenceSchema = z.discriminatedUnion("type", [
  ScreenshotSchema,
  z.strictObject({
    type: z.literal("diff"),
    from: SnapshotTagSchema,
    to: SnapshotTagSchema,
    change: Text.optional(),
  }),
  z.strictObject({ type: z.literal("snapshot"), tag: SnapshotTagSchema, field: Text.optional() }),
  CodeSchema,
]);
export type Evidence = z.infer<typeof EvidenceSchema>;

// "C1-day2#3": the third complaint of diaries/C1-day2.md. One item may resolve
// several, and one may be cited by several items.
const ComplaintRefs = z
  .array(
    z
      .string()
      .regex(/^.+#[1-9][0-9]*$/, 'use "<diary file without .md>#<number>", e.g. "C1-day2#3"'),
  )
  .optional();

const EvidenceList = z.array(EvidenceSchema).min(1, "at least one piece of evidence is required");
const BlockerSchema = z.enum(["product", "offer", "delivery"]);
export type Blocker = z.infer<typeof BlockerSchema>;

const PromiseRecordSchema = z.discriminatedUnion("state", [
  z.strictObject({
    id: IdSchema,
    state: z.literal("verified"),
    evidence: EvidenceList,
    // Why a state-changing promise has no snapshot or diff behind it.
    no_reader: Text.optional(),
    note: Text.optional(),
  }),
  z.strictObject({
    id: IdSchema,
    state: z.literal("failed"),
    blocked_by: BlockerSchema,
    evidence: EvidenceList,
    note: Text.optional(),
  }),
  z.strictObject({
    id: IdSchema,
    state: z.literal("after_intervention"),
    // A delivery setup (filling a phone on the public page) is a condition;
    // a rescue by support carries the original block forward.
    intervention: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("delivery_setup"), description: Text }),
      z.strictObject({
        type: z.literal("rescue"),
        description: Text,
        blocked_by: z.enum(["product", "offer"]),
      }),
    ]),
    evidence: EvidenceList,
    no_reader: Text.optional(),
    note: Text.optional(),
  }),
  z.strictObject({ id: IdSchema, state: z.literal("untested"), reason: Text }),
]);
export type PromiseRecord = z.infer<typeof PromiseRecordSchema>;

export const VERDICTS = ["ship", "ship_with_help", "do_not_ship", "insufficient_evidence"] as const;
export type Verdict = (typeof VERDICTS)[number];

// Whether the baseline already has the problem. The evidence is of the live
// version: a screenshot of it, or a file:line in the baseline checkout.
const OriginSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.enum(["new", "existing"]),
    reason: Text,
    evidence: z
      .array(z.discriminatedUnion("type", [ScreenshotSchema, CodeSchema]))
      .min(1, "at least one piece of evidence is required"),
  }),
  z.strictObject({ type: z.literal("unknown"), reason: Text.optional() }),
]);

const AreaSchema = z.enum(["product", "offer", "delivery"]);
export type Area = z.infer<typeof AreaSchema>;

export const ReportSchema = z.strictObject({
  version: z.literal(1),
  sheets: z
    .array(
      z.strictObject({
        id: IdSchema,
        summary: Text,
        promises: z.array(PromiseRecordSchema),
        delivery_conditions: z.array(Text).default([]),
        fix: z
          .strictObject({
            product: z.array(Text).default([]),
            offer: z.array(Text).default([]),
            delivery: z.array(Text).default([]),
          })
          .default({ product: [], offer: [], delivery: [] }),
        written_verdict: z.enum(VERDICTS).optional(),
      }),
    )
    .min(1),
  findings: z
    .array(
      z
        .strictObject({
          id: IdSchema,
          title: Text,
          sheet: IdSchema,
          promise: IdSchema.optional(),
          area: AreaSchema,
          // A blocker stops a promise; a friction makes it harder but it holds.
          severity: z.enum(["blocker", "friction"]),
          after_intervention: z.boolean().default(false),
          evidence: EvidenceList,
          origin: OriginSchema.optional(),
          complaints: ComplaintRefs,
        })
        .refine((h) => h.severity !== "blocker" || h.promise !== undefined, {
          message: "a blocker finding must say which promise it blocks",
          path: ["promise"],
        }),
    )
    .default([]),
  dismissed: z
    .array(
      z.strictObject({
        title: Text,
        type: z.enum(["environment_artifact", "false_positive", "unconfirmed"]),
        reason: Text,
        sheet: IdSchema.optional(),
        complaints: ComplaintRefs,
      }),
    )
    .default([]),
  untested: z
    .array(z.strictObject({ text: Text, reason: Text, sheet: IdSchema.optional() }))
    .default([]),
});
export type Report = z.infer<typeof ReportSchema>;
export type SheetReport = Report["sheets"][number];
export type Finding = Report["findings"][number];

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const Manifest = z.record(z.string(), Sha256);
export type Manifest = z.infer<typeof Manifest>;

export const SealSchema = z.strictObject({
  paperfolk_seal: z.literal(1),
  sealed_at: z.iso.datetime(),
  // Set by the first seal and kept by every re-seal: whether check requires a
  // destination for each complaint. Absent in rehearsals sealed before 0.1.3.
  complaints_required: z.literal(true).optional(),
  files: Manifest,
  // Each earlier seal, with what the re-seal that replaced it changed and
  // which snapshots had already been taken by then.
  history: z
    .array(
      z.strictObject({
        sealed_at: z.iso.datetime(),
        files: Manifest,
        changes: z.array(z.string()).default([]),
        prior_snapshots: z.array(SnapshotTagSchema).default([]),
      }),
    )
    .default([]),
});
export type Seal = z.infer<typeof SealSchema>;

export const SnapshotFileSchema = z.strictObject({
  paperfolk_snapshot: z.literal(1),
  tag: SnapshotTagSchema,
  taken_at: z.iso.datetime(),
  after_intervention: z.boolean(),
  marker: z.literal("AFTER_INTERVENTION").nullable(),
  command: z.array(z.string()),
  format: z.enum(["json", "text"]),
  // SHA-256 of reader files inside the rehearsal folder (snapshot.sh…).
  reader_sha256: z.record(z.string(), Sha256).default({}),
  data: z.unknown(),
});
export type SnapshotFile = z.infer<typeof SnapshotFileSchema>;

// map.yaml: the product's capabilities, so several rehearsals can say how
// much of the product they covered and how much of it held.
export const ProductMapSchema = z
  .strictObject({
    version: z.literal(1),
    product: Text,
    revision: Text.optional(),
    capabilities: z
      .array(
        z
          .strictObject({
            id: IdSchema,
            domain: Text,
            title: Text,
            critical: z.boolean(),
            testable: z.boolean(),
            untestable_reason: Text.optional(),
          })
          .refine((c) => c.testable || c.untestable_reason !== undefined, {
            message: "an untestable capability must say why (untestable_reason)",
            path: ["untestable_reason"],
          })
          .refine((c) => !c.testable || c.untestable_reason === undefined, {
            message: "untestable_reason only applies with testable: false",
            path: ["untestable_reason"],
          }),
      )
      .min(1, "declare at least one capability"),
  })
  .superRefine((map, ctx) => {
    const seen = new Set<string>();
    map.capabilities.forEach((c, index) => {
      if (seen.has(c.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["capabilities", index, "id"],
          message: `duplicate capability: ${c.id}`,
        });
      }
      seen.add(c.id);
    });
  });
export type ProductMap = z.infer<typeof ProductMapSchema>;
export type Capability = ProductMap["capabilities"][number];
