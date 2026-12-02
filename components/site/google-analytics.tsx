import { gaConfig, gaInitScript, gaScriptSrc, isGaActive } from "@/lib/analytics";

/**
 * Google Analytics, only when it is on and an id is set (lib/analytics.ts). Plain `<script>` tags
 * in `<head>`, so they are in the page source (which Google's tag checker reads) and carry this
 * request's CSP nonce. Renders nothing otherwise.
 */
export function GoogleAnalytics({ nonce }: { nonce: string | undefined }) {
  if (!isGaActive()) return null;
  return (
    <>
      <script async src={gaScriptSrc(gaConfig.measurementId)} nonce={nonce} />
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: gaInitScript(gaConfig.measurementId) }} />
    </>
  );
}
