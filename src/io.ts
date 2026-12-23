// What a command may touch of its process: the working folder and the two
// output streams. Exit codes are the CLI contract documented in README.md.

export type Io = {
  readonly cwd: string;
  out(line: string): void;
  err(line: string): void;
};

export const EXIT = {
  /** Every customer can be shipped (with or without help). */
  ok: 0,
  /** At least one customer must not be shipped. */
  doNotShip: 1,
  /** Configuration, validation or integrity error: nothing was decided. */
  usage: 2,
  /** No "do not ship", but at least one customer lacks the evidence to decide. */
  insufficient: 3,
  /** A bug in Paperfolk itself. */
  internal: 70,
} as const;

export const VERSION = "0.1.2";

// Keep paths in printed commands safe to paste into a shell.
export function shellArg(value: string): string {
  return /^[\w./-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}
