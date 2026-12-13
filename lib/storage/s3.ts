import { EMPTY_PAYLOAD_HASH, encodeKeyPath, sha256Hex, signRequest } from "./sigv4.ts";

/**
 * The few S3 calls the scripts need (put, get, head, delete one object), over plain HTTPS with the signature of ./sigv4.ts.
 * The site itself never calls S3: pictures are public and the page only needs their address (objectUrl).
 */

export interface S3Config {
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const REGION = /^[a-z]{2}(?:-[a-z]+)+-\d$/;
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
/** The keys this project writes: lower-case folders and file names, nothing that could climb out of a folder. */
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

export function isSafeKey(key: string): boolean {
  return key.length <= 200 && KEY.test(key);
}

/** The four variables of the project's .env; null when one is missing or malformed (a bucket with dots would break the HTTPS name). */
export function s3ConfigFromEnv(env: Record<string, string | undefined> = process.env): S3Config | null {
  const region = env.AWS_REGION?.trim() ?? "";
  const bucket = env.AWS_S3_BUCKET?.trim() ?? "";
  const accessKeyId = env.AWS_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY?.trim() ?? "";
  if (!REGION.test(region) || !BUCKET.test(bucket) || accessKeyId === "" || secretAccessKey === "") return null;
  return { region, bucket, accessKeyId, secretAccessKey };
}

export const objectHost = (config: Pick<S3Config, "bucket" | "region">): string => `${config.bucket}.s3.${config.region}.amazonaws.com`;

/** The public address of an object, once the bucket allows reading it. */
export function objectUrl(config: Pick<S3Config, "bucket" | "region">, key: string): string {
  if (!isSafeKey(key)) throw new Error(`Unsafe object key: ${key}`);
  return `https://${objectHost(config)}${encodeKeyPath(`/${key}`)}`;
}

export interface PutOptions {
  contentType: string;
  cacheControl?: string;
}

async function send(config: S3Config, method: string, key: string, options: { body?: Uint8Array; headers?: Record<string, string>; signed?: boolean } = {}): Promise<Response> {
  if (!isSafeKey(key)) throw new Error(`Unsafe object key: ${key}`);
  const url = objectUrl(config, key);
  const body = options.body;
  const headers = options.headers ?? {};
  const signed =
    options.signed === false
      ? { headers }
      : signRequest({
          method,
          host: objectHost(config),
          path: `/${key}`,
          headers,
          payloadHash: body ? sha256Hex(body) : EMPTY_PAYLOAD_HASH,
          region: config.region,
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        });
  return fetch(url, { method, headers: signed.headers, body: body ? Buffer.from(body) : undefined, redirect: "manual", signal: AbortSignal.timeout(60_000) });
}

export function putObject(config: S3Config, key: string, body: Uint8Array, options: PutOptions): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": options.contentType };
  if (options.cacheControl) headers["Cache-Control"] = options.cacheControl;
  return send(config, "PUT", key, { body, headers });
}

export const getObject = (config: S3Config, key: string, signed = true): Promise<Response> => send(config, "GET", key, { signed });
export const headObject = (config: S3Config, key: string, signed = true): Promise<Response> => send(config, "HEAD", key, { signed });
export const deleteObject = (config: S3Config, key: string): Promise<Response> => send(config, "DELETE", key);

/** The code S3 puts in an error answer ("AccessDenied", "NoSuchBucket"...), or null. */
export function s3ErrorCode(xml: string): string | null {
  return /<Code>([A-Za-z]+)<\/Code>/.exec(xml)?.[1] ?? null;
}
