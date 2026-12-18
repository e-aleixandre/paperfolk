// What a command may touch of its process: the working folder and the two
// output streams. Exit codes are the CLI contract documented in README.md.

export type Io = {
  readonly cwd: string;
  out(line: string): void;
  err(line: string): void;
};

export const EXIT = {
  /** Every customer can be delivered (with or without help). */
  ok: 0,
  /** At least one customer must not be delivered. */
  noEntregar: 1,
  /** Configuration, validation or integrity error: nothing was decided. */
  usage: 2,
  /** No "do not deliver", but at least one customer has no basis to decide. */
  sinBase: 3,
  /** A bug in Paperfolk itself. */
  internal: 70,
} as const;

export const VERSION = "2.0.0-alpha.0";
