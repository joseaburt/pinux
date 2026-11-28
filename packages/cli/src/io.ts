/** Everything the CLI needs from the outside world, so tests can drive it without a terminal. */
export interface Io {
  out(text: string): void;
  err(text: string): void;
  stdin: NodeJS.ReadableStream;
  /** True when output goes to a terminal: colors and live updates are allowed. */
  isTTY: boolean;
  env: Record<string, string | undefined>;
  now(): Date;
  /** Width of the terminal. Tables are made to fit. */
  columns: number;
  /** Runs a CLI's sign-in with the terminal. Tests replace it; by default the real command runs with inherited stdio. */
  runLogin?: (login: {
    command: string;
    args: string[];
    env: Record<string, string | undefined>;
  }) => Promise<number>;
}

/**
 * `pinux accounts | head` closes the pipe while we still write: that is not an error. Leave quietly, as `ls` does.
 *
 * @param stream - the stream to watch (stdout or stderr).
 * @param exit - how to leave; `process.exit` by default.
 */
export function exitOnBrokenPipe(
  stream: NodeJS.EventEmitter,
  exit: (code: number) => void = (code) => process.exit(code),
): void {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") exit(0);
    else throw error;
  });
}

/** The real terminal. */
export function realIo(): Io {
  exitOnBrokenPipe(process.stdout);
  exitOnBrokenPipe(process.stderr);
  return {
    out: (text) => void process.stdout.write(text),
    err: (text) => void process.stderr.write(text),
    stdin: process.stdin,
    isTTY: process.stdout.isTTY,
    env: process.env,
    now: () => new Date(),
    columns: Math.min(process.stdout.columns || 80, 120),
  };
}
