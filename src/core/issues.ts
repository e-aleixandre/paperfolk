import type { z } from "zod";

// One problem the user has to fix, said where it is and what to do.
export type Problem = { readonly where: string; readonly message: string };

export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problems: ReadonlyArray<Problem> };

function pathOf(path: ReadonlyArray<PropertyKey>): string {
  const parts = path.map((part, index) => {
    if (typeof part === "number") return `[${part}]`;
    return index === 0 ? String(part) : `.${String(part)}`;
  });
  return parts.length === 0 ? "" : ` → ${parts.join("")}`;
}

/** Validates external data and turns every Zod issue into a located problem. */
export function parseWith<S extends z.ZodType>(
  schema: S,
  value: unknown,
  file: string,
): Parsed<z.infer<S>> {
  const result = schema.safeParse(value);
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    problems: result.error.issues.map((issue) => ({
      where: `${file}${pathOf(issue.path)}`,
      message: issue.message,
    })),
  };
}

export function formatProblem(problem: Problem): string {
  return `${problem.where}: ${problem.message}`;
}
