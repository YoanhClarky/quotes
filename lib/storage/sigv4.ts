import { createHash, createHmac } from "node:crypto";

/**
 * AWS Signature Version 4, which is how a request to S3 proves who sends it. Written here (about fifty lines of HMAC) rather than
 * pulling in the AWS SDK, which is hundreds of packages for the three calls the site's scripts make. It is checked against the
 * worked example in the AWS documentation (see sigv4.test.ts), and the real bucket is the final judge.
 */

export interface SignInput {
  method: string;
  host: string;
  /** The path as an object key: "/authors/seneca.jpg". Encoded here, once, as S3 expects. */
  path: string;
  query?: Record<string, string>;
  /** Headers to send and sign besides host, x-amz-date and x-amz-content-sha256 (those are added). */
  headers?: Record<string, string>;
  /** Hex sha256 of the body ("e3b0c442..." for an empty one). */
  payloadHash: string;
  region: string;
  service?: string;
  accessKeyId: string;
  secretAccessKey: string;
  now?: Date;
}

export const EMPTY_PAYLOAD_HASH = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

export const sha256Hex = (data: string | Uint8Array): string => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string): Buffer => createHmac("sha256", key).update(data).digest();

/** RFC 3986 encoding: what the signature is computed on. */
const encode = (text: string): string => encodeURIComponent(text).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

/** Each segment of a key encoded once; the slashes stay. */
export function encodeKeyPath(path: string): string {
  return path.split("/").map(encode).join("/");
}

export function amzDate(now: Date): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export interface Signed {
  /** Everything to send with the request except Host, which the HTTP client sets. */
  headers: Record<string, string>;
  signature: string;
  signedHeaders: string;
}

export function signRequest(input: SignInput): Signed {
  const service = input.service ?? "s3";
  const date = amzDate(input.now ?? new Date());
  const day = date.slice(0, 8);

  const headers: Record<string, string> = { ...input.headers, "x-amz-content-sha256": input.payloadHash, "x-amz-date": date };
  const toSign: Record<string, string> = { host: input.host };
  for (const [name, value] of Object.entries(headers)) toSign[name.toLowerCase()] = value.trim().replace(/\s+/g, " ");
  const names = Object.keys(toSign).sort();
  const signedHeaders = names.join(";");

  const canonicalQuery = Object.entries(input.query ?? {})
    .map(([name, value]) => [encode(name), encode(value)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
  const canonicalRequest = [
    input.method.toUpperCase(),
    encodeKeyPath(input.path),
    canonicalQuery,
    names.map((name) => `${name}:${toSign[name]}\n`).join(""),
    signedHeaders,
    input.payloadHash,
  ].join("\n");

  const scope = `${day}/${input.region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", date, scope, sha256Hex(canonicalRequest)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${input.secretAccessKey}`, day), input.region), service), "aws4_request");
  const signature = createHmac("sha256", key).update(stringToSign).digest("hex");

  return {
    headers: { ...headers, Authorization: `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` },
    signature,
    signedHeaders,
  };
}
