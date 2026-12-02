import { createHmac, randomBytes } from "node:crypto";

/** A visitor's address, masked: a keyed hash, cut short. It links events together, it does not reveal the address. */
export function maskIp(ip: string, secret: string): string {
  return createHmac("sha256", secret).update(ip).digest("hex").slice(0, 12);
}

/** The path of a request, fit for a log line: no query string (it can hold tokens), bounded, printable. */
export function loggablePath(pathname: string): string {
  const withoutQuery = pathname.split("?")[0];
  return withoutQuery.replace(/[\u0000-\u001f\u007f]/g, "?").slice(0, 120);
}

export interface AbuseLogEvent {
  event: string;
  /** The visitor's address as the guard sees it. It is masked here, never written as is. */
  ip: string;
  path: string;
  [detail: string]: string | number | boolean | undefined;
}

/**
 * Writes abuse events as one JSON line each. Data minimisation: no raw address, no user agent, no
 * query string, no cookie. The same event from the same visitor is written at most once per
 * `repeatMs`, so an attack cannot fill the disk through the log.
 */
export class AbuseLogger {
  private readonly lastWritten = new Map<string, number>();
  private readonly secret: string;
  private readonly sink: (line: string) => void;
  private readonly repeatMs: number;
  private readonly now: () => number;

  constructor(
    secret: string = randomBytes(16).toString("hex"),
    sink: (line: string) => void = (line) => console.info(line),
    repeatMs = 60_000,
    now: () => number = Date.now,
  ) {
    this.secret = secret;
    this.sink = sink;
    this.repeatMs = repeatMs;
    this.now = now;
  }

  log({ ip, path, event, ...detail }: AbuseLogEvent): void {
    const client = maskIp(ip, this.secret);
    const time = this.now();
    const key = `${client}:${event}`;
    const previous = this.lastWritten.get(key);
    if (previous !== undefined && time - previous < this.repeatMs) return;

    this.lastWritten.delete(key);
    this.lastWritten.set(key, time);
    if (this.lastWritten.size > 5_000) {
      const oldest = this.lastWritten.keys().next().value;
      if (oldest !== undefined) this.lastWritten.delete(oldest);
    }

    this.sink(JSON.stringify({ ts: new Date(time).toISOString(), type: "abuse", event, client, path: loggablePath(path), ...detail }));
  }
}
