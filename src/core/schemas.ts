import { z } from "zod";

// Contracts of every file Paperfolk reads. They are strict on purpose: an
// unknown key is far more often a typo in a promise or an evidence than a
// new feature, and a typo must never silently weaken a verdict.

z.config(z.locales.es());

const Text = z.string().trim().min(1, "no puede estar vacío");

export const IdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/, "usa letras, números, «.», «_» o «-», sin espacios");

// A path inside the rehearsal folder (or the product repo): relative, forward
// slashes, and every segment starts with a letter, digit or "_", so "." and
// ".." can never appear and the path cannot leave its root.
const SEGMENT = "[A-Za-z0-9_][A-Za-z0-9_.@+-]*";
export const RELATIVE_PATH = new RegExp(`^${SEGMENT}(?:/${SEGMENT})*$`);
export const RelativePathSchema = z
  .string()
  .regex(RELATIVE_PATH, "ruta relativa sin «..», sin «/» inicial ni espacios");

// No "-" in tags, so diff-<de>-<a> file names can never collide.
export const SnapshotTagSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_]{0,47}$/, "etiqueta como S_0, S_1, S_1b o S_2 (sin «-»)");

export const CODE_REF = new RegExp(
  `^(${SEGMENT}(?:/${SEGMENT})*):([1-9][0-9]*)(?:-([1-9][0-9]*))?$`,
);
const CodeRefSchema = z.string().regex(CODE_REF, "usa «ruta/al/archivo.ts:línea» o «…:inicio-fin»");

// Name of a repository in producto.repos: the first segment of a code path.
const REPO_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/;

export const EnsayoSchema = z.strictObject({
  version: z.literal(1),
  producto: z
    .strictObject({
      nombre: Text,
      revision: Text,
      url: Text.optional(),
      // Local checkout of the product, so code evidence can be checked.
      repo: Text.optional(),
      // Several checkouts (backend, web…): «backend/src/x.ts:12» resolves
      // against repos.backend.
      repos: z.record(z.string(), Text).optional(),
    })
    .refine((p) => Object.keys(p.repos ?? {}).every((name) => REPO_NAME.test(name)), {
      message: "cada nombre de producto.repos es un solo segmento, sin «/» ni espacios",
      path: ["repos"],
    })
    .refine((p) => p.repo === undefined || p.repos === undefined, {
      message: "usa producto.repo o producto.repos, no los dos",
      path: ["repos"],
    })
    .refine((p) => p.repos === undefined || Object.keys(p.repos).length > 0, {
      message: "producto.repos necesita al menos un repositorio",
      path: ["repos"],
    }),
  zona_horaria: Text,
  responsable: Text.optional(),
  snapshot: z.strictObject({
    command: z.array(Text).min(1, "indica el programa y sus argumentos"),
    timeout_seconds: z.int().min(1).max(600).default(60),
    format: z.enum(["json", "text"]).default("json"),
    read_only: z.literal(
      true,
      "la lectura de estado tiene que ser de solo lectura (read_only: true)",
    ),
    read_only_how: z.string().trim().min(10, "explica cómo se garantiza el solo lectura"),
    ignore_fields: z.array(Text).default(["captured_at"]),
    // Field shown next to an id in diffs: wines[id=7] (Alcorta Crianza).
    label_field: Text.optional(),
  }),
  desmontaje: z.array(Text).default([]),
});
export type Ensayo = z.infer<typeof EnsayoSchema>;

const PromesaFichaSchema = z.strictObject({
  id: IdSchema,
  texto: Text,
  critica: z.boolean(),
  depende_de: Text.optional(),
  // The promise writes business state: screenshots alone cannot verify it.
  muta_estado: z.boolean().optional(),
  // Entry of mapa.yaml this promise covers.
  capacidad: IdSchema.optional(),
});
export type PromesaFicha = z.infer<typeof PromesaFichaSchema>;

export const FichaSchema = z
  .strictObject({
    version: z.literal(1),
    id: IdSchema,
    cliente: Text,
    perfil: Text,
    punto_de_partida: Text,
    roles: z
      .array(
        z.strictObject({
          rol: Text,
          dispositivo: z.enum(["escritorio", "tableta", "móvil"]),
          viewport: z
            .string()
            .regex(/^[0-9]{3,4}x[0-9]{3,4}$/, "usa ANCHOxALTO, p. ej. 390x844")
            .optional(),
        }),
      )
      .min(1),
    promesas: z.array(PromesaFichaSchema).min(1, "declara al menos una promesa vendida"),
    dia_1: z.array(Text).min(1, "declara al menos un encargo del Día 1"),
    dia_2: z.array(Text).default([]),
  })
  .superRefine((ficha, ctx) => {
    const seen = new Set<string>();
    ficha.promesas.forEach((promesa, index) => {
      if (seen.has(promesa.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["promesas", index, "id"],
          message: `promesa repetida: ${promesa.id}`,
        });
      }
      seen.add(promesa.id);
    });
  });
export type Ficha = z.infer<typeof FichaSchema>;

export const EvidenciaSchema = z.discriminatedUnion("tipo", [
  z.strictObject({
    tipo: z.literal("captura"),
    ruta: RelativePathSchema.regex(
      /^capturas\/.+\.(?:png|jpe?g|webp|gif)$/i,
      "una captura vive en capturas/ y es una imagen (.png, .jpg, .webp o .gif)",
    ),
    nota: Text.optional(),
  }),
  z.strictObject({
    tipo: z.literal("diff"),
    de: SnapshotTagSchema,
    a: SnapshotTagSchema,
    cambio: Text.optional(),
  }),
  z.strictObject({ tipo: z.literal("snapshot"), tag: SnapshotTagSchema, campo: Text.optional() }),
  z.strictObject({ tipo: z.literal("codigo"), ref: CodeRefSchema }),
]);
export type Evidencia = z.infer<typeof EvidenciaSchema>;

const Evidencias = z.array(EvidenciaSchema).min(1, "hace falta al menos una evidencia");
const Bloqueo = z.enum(["producto", "oferta", "entrega"]);
export type Bloqueo = z.infer<typeof Bloqueo>;

const PromesaActaSchema = z.discriminatedUnion("estado", [
  z.strictObject({
    id: IdSchema,
    estado: z.literal("verificada"),
    evidencias: Evidencias,
    // Why a state-changing promise has no snapshot or diff behind it.
    sin_lector: Text.optional(),
    nota: Text.optional(),
  }),
  z.strictObject({
    id: IdSchema,
    estado: z.literal("fallida"),
    bloqueo: Bloqueo,
    evidencias: Evidencias,
    nota: Text.optional(),
  }),
  z.strictObject({
    id: IdSchema,
    estado: z.literal("tras_intervencion"),
    // A delivery setup (filling a phone on the public page) is a condition;
    // a rescue by support carries the original block forward.
    intervencion: z.discriminatedUnion("tipo", [
      z.strictObject({ tipo: z.literal("configuracion_entrega"), descripcion: Text }),
      z.strictObject({
        tipo: z.literal("rescate"),
        descripcion: Text,
        bloqueo_original: z.enum(["producto", "oferta"]),
      }),
    ]),
    evidencias: Evidencias,
    sin_lector: Text.optional(),
    nota: Text.optional(),
  }),
  z.strictObject({ id: IdSchema, estado: z.literal("no_ensayada"), motivo: Text }),
]);
export type PromesaActa = z.infer<typeof PromesaActaSchema>;

export const VEREDICTOS = [
  "entregar",
  "entregar_con_ayuda",
  "no_entregar",
  "sin_base_para_decidir",
] as const;
export type Veredicto = (typeof VEREDICTOS)[number];

const Area = z.enum(["producto", "oferta", "entrega"]);
export type Area = z.infer<typeof Area>;

export const ActaSchema = z.strictObject({
  version: z.literal(1),
  fichas: z
    .array(
      z.strictObject({
        id: IdSchema,
        resumen: Text,
        promesas: z.array(PromesaActaSchema),
        condiciones_entrega: z.array(Text).default([]),
        arreglar: z
          .strictObject({
            producto: z.array(Text).default([]),
            oferta: z.array(Text).default([]),
            entrega: z.array(Text).default([]),
          })
          .default({ producto: [], oferta: [], entrega: [] }),
        veredicto_redactado: z.enum(VEREDICTOS).optional(),
      }),
    )
    .min(1),
  hallazgos: z
    .array(
      z
        .strictObject({
          id: IdSchema,
          titulo: Text,
          ficha: IdSchema,
          promesa: IdSchema.optional(),
          area: Area,
          // A block stops a promise; a friction makes it harder but it holds.
          gravedad: z.enum(["bloqueante", "friccion"]),
          tras_intervencion: z.boolean().default(false),
          evidencias: Evidencias,
        })
        .refine((h) => h.gravedad !== "bloqueante" || h.promesa !== undefined, {
          message: "un hallazgo bloqueante tiene que decir qué promesa bloquea",
          path: ["promesa"],
        }),
    )
    .default([]),
  descartados: z
    .array(
      z.strictObject({
        titulo: Text,
        tipo: z.enum(["artefacto_entorno", "falso_positivo", "no_confirmado"]),
        motivo: Text,
        ficha: IdSchema.optional(),
      }),
    )
    .default([]),
  no_ensayado: z
    .array(z.strictObject({ texto: Text, motivo: Text, ficha: IdSchema.optional() }))
    .default([]),
});
export type Acta = z.infer<typeof ActaSchema>;
export type FichaActa = Acta["fichas"][number];

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const Manifest = z.record(z.string(), Sha256);
export type Manifest = z.infer<typeof Manifest>;

export const SealSchema = z.strictObject({
  paperfolk_seal: z.literal(1),
  sealed_at: z.iso.datetime(),
  files: Manifest,
  // Each earlier seal, with what the re-seal that replaced it changed and
  // which snapshots had already been taken by then.
  history: z
    .array(
      z.strictObject({
        sealed_at: z.iso.datetime(),
        files: Manifest,
        cambios: z.array(z.string()).default([]),
        snapshots_previos: z.array(SnapshotTagSchema).default([]),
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
  marker: z.literal("TRAS_INTERVENCION").nullable(),
  command: z.array(z.string()),
  format: z.enum(["json", "text"]),
  // SHA-256 of reader files inside the rehearsal folder (snapshot.sh…).
  reader_sha256: z.record(z.string(), Sha256).default({}),
  data: z.unknown(),
});
export type SnapshotFile = z.infer<typeof SnapshotFileSchema>;

// mapa.yaml: the product's capabilities, so several rehearsals can say how
// much of the product they covered and how much of it held.
export const MapaSchema = z
  .strictObject({
    version: z.literal(1),
    producto: Text,
    revision: Text.optional(),
    capacidades: z
      .array(
        z
          .strictObject({
            id: IdSchema,
            dominio: Text,
            titulo: Text,
            critica: z.boolean(),
            ensayable: z.boolean(),
            motivo_no_ensayable: Text.optional(),
          })
          .refine((c) => c.ensayable || c.motivo_no_ensayable !== undefined, {
            message: "una capacidad no ensayable tiene que decir por qué (motivo_no_ensayable)",
            path: ["motivo_no_ensayable"],
          })
          .refine((c) => !c.ensayable || c.motivo_no_ensayable === undefined, {
            message: "motivo_no_ensayable solo vale con ensayable: false",
            path: ["motivo_no_ensayable"],
          }),
      )
      .min(1, "declara al menos una capacidad"),
  })
  .superRefine((mapa, ctx) => {
    const seen = new Set<string>();
    mapa.capacidades.forEach((c, index) => {
      if (seen.has(c.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["capacidades", index, "id"],
          message: `capacidad repetida: ${c.id}`,
        });
      }
      seen.add(c.id);
    });
  });
export type Mapa = z.infer<typeof MapaSchema>;
export type Capacidad = Mapa["capacidades"][number];
