/**
 * Where the portraits of authors are kept: one public folder (`authors/`) of the project's S3 bucket. The bucket name and region
 * are not secrets (they are in every picture address); the keys that can write there never leave the machine that runs the
 * script. Kept apart from portraits.ts so the security headers can use it without pulling in the data.
 */
export const PORTRAIT_BUCKET = "quotes-codigone-storage-2026";
export const PORTRAIT_REGION = "eu-north-1";
export const PORTRAIT_ORIGIN = `https://${PORTRAIT_BUCKET}.s3.${PORTRAIT_REGION}.amazonaws.com`;
