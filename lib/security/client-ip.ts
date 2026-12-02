import { isIP } from "node:net";

/** The least that a headers object has to offer, so tests do not need a real `Headers`. */
export interface HeaderReader {
  get(name: string): string | null;
}

/**
 * A visitor's address as a key for counters, or null when the value is not an IP address.
 * IPv4 is kept whole. IPv6 is reduced to its /64 network, because a single visitor controls a whole
 * /64 and could otherwise rotate through addresses to dodge every limit.
 */
export function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (value === "" || value.length > 64) return null;

  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value);
  if (bracketed) value = bracketed[1];
  else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(value)) value = value.slice(0, value.lastIndexOf(":"));

  const version = isIP(value);
  if (version === 4) return value;
  if (version !== 6) return null;

  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(value);
  if (mapped && isIP(mapped[1]) === 4) return mapped[1];

  return ipv6Network(value);
}

/** The first four groups of an IPv6 address, written the same way for every spelling of it. */
function ipv6Network(address: string): string | null {
  let text = address.toLowerCase();
  const zone = text.indexOf("%");
  if (zone !== -1) text = text.slice(0, zone);

  // A dotted IPv4 tail (::1.2.3.4) counts for two groups.
  const dotted = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number);
    text = text.slice(0, dotted.index) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const [head, tail, ...extra] = text.split("::");
  if (extra.length > 0) return null;
  const headGroups = head === "" ? [] : head.split(":");
  const tailGroups = tail === undefined || tail === "" ? [] : tail.split(":");
  const missing = 8 - headGroups.length - tailGroups.length;
  if (tail === undefined ? headGroups.length !== 8 : missing < 0) return null;

  const groups = [...headGroups, ...Array<string>(tail === undefined ? 0 : missing).fill("0"), ...tailGroups];
  if (groups.length !== 8) return null;
  const network = groups.slice(0, 4).map((group) => Number.parseInt(group, 16));
  if (network.some((group) => Number.isNaN(group) || group < 0 || group > 0xffff)) return null;
  return `${network.map((group) => group.toString(16)).join(":")}::/64`;
}

/**
 * The visitor's address, read from the header that a proxy you trust sets.
 *
 * Which header is trustworthy depends on the deployment and cannot be guessed:
 * - `CLIENT_IP_HEADER` names it explicitly. If it is set and missing from the request, the answer
 *   is "unknown": there is no fallback to a header that a visitor could have written.
 * - Otherwise `cf-connecting-ip` (Cloudflare), then `x-real-ip` (nginx with `proxy_set_header`).
 * `x-forwarded-for` is never read: a visitor can write the start of it, and its end is the proxy.
 *
 * Null means unknown. Callers must then skip per-visitor limits rather than share one bucket.
 */
export function clientIp(
  headers: HeaderReader,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const configured = env.CLIENT_IP_HEADER?.trim().toLowerCase();
  if (configured) return normalizeIp(headers.get(configured));
  return normalizeIp(headers.get("cf-connecting-ip")) ?? normalizeIp(headers.get("x-real-ip"));
}
