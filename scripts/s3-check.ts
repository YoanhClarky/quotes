import { randomBytes } from "node:crypto";

import nextEnv from "@next/env";

import { deleteObject, getObject, headObject, objectHost, objectUrl, putObject, s3ConfigFromEnv, s3ErrorCode } from "../lib/storage/s3.ts";
import { sha256Hex, signRequest } from "../lib/storage/sigv4.ts";

// Checks the S3 bucket of the project with one round trip on a throw-away file: write it, read it back with the keys, read it
// without keys (is the folder public?), delete it. It prints status codes and S3's error codes, never a key.
//
//   npm run s3:check
nextEnv.loadEnvConfig(process.cwd());

const config = s3ConfigFromEnv();
if (config === null) {
  console.log("AWS_REGION, AWS_S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must all be set in .env.");
  process.exit(1);
}
console.log(`bucket ${config.bucket} in ${config.region}`);

const key = `authors/check/ping-${randomBytes(4).toString("hex")}.txt`;
const content = new TextEncoder().encode(`ping ${new Date().toISOString()}`);

async function step(label: string, run: () => Promise<Response>, expected: number[]): Promise<Response | null> {
  try {
    const response = await run();
    const code = response.status >= 400 && response.headers.get("content-type")?.includes("xml") ? s3ErrorCode(await response.clone().text()) : null;
    const verdict = expected.includes(response.status) ? "ok" : "unexpected";
    console.log(`${label.padEnd(34)} ${response.status} ${code ?? ""} ${verdict === "ok" ? "" : "<-- unexpected"}`.trimEnd());
    return response;
  } catch (error) {
    console.log(`${label.padEnd(34)} failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

const put = await step("PUT (with the keys)", () => putObject(config, key, content, { contentType: "text/plain", cacheControl: "public, max-age=60" }), [200]);
if (put?.status === 200) {
  const signedGet = await step("GET (with the keys)", () => getObject(config, key), [200]);
  if (signedGet?.status === 200) console.log(`${"  content identical".padEnd(34)} ${(await signedGet.text()) === new TextDecoder().decode(content)}`);
  await step("HEAD (with the keys)", () => headObject(config, key), [200]);
  await step("GET (no keys: is it public?)", () => getObject(config, key, false), [200, 403]);
  await step("DELETE (with the keys)", () => deleteObject(config, key), [204]);
  await step("GET after delete", () => getObject(config, key), [404]);
  console.log(`\nAddress a public picture would have: ${objectUrl(config, "authors/example.jpg")}`);
}

if (put?.status !== 200) {
  // The request was signed correctly (a wrong signature is "SignatureDoesNotMatch") but not allowed. Say whose keys these are and
  // what they can do at the bucket level, so the policy to fix is the right one. Only the user's name is shown, not the account.
  console.log("\nDiagnosis");
  const sign = (host: string, method: string, path: string, region: string, service: string, body: string, headers: Record<string, string> = {}) =>
    signRequest({ method, host, path, headers, payloadHash: sha256Hex(body), region, service, accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey });

  const stsHost = `sts.${config.region}.amazonaws.com`;
  const form = "Action=GetCallerIdentity&Version=2011-06-15";
  const identity = await fetch(`https://${stsHost}/`, {
    method: "POST",
    headers: sign(stsHost, "POST", "/", config.region, "sts", form, { "Content-Type": "application/x-www-form-urlencoded; charset=utf-8" }).headers,
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await identity.text();
  if (identity.ok) console.log(`keys belong to: ${/arn:aws:iam::\d+:(\S+?)<\/Arn>/.exec(text)?.[1] ?? "unknown"}`);
  else console.log(`GetCallerIdentity ${identity.status} ${s3ErrorCode(text) ?? ""}`);

  const host = objectHost(config);
  const head = await fetch(`https://${host}/`, { method: "HEAD", headers: sign(host, "HEAD", "/", config.region, "s3", "").headers, redirect: "manual", signal: AbortSignal.timeout(30_000) });
  console.log(`HEAD bucket (needs s3:ListBucket): ${head.status}${head.headers.get("x-amz-bucket-region") ? ` region ${head.headers.get("x-amz-bucket-region")}` : ""}`);
}
