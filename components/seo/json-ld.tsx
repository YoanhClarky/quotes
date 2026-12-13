import { serializeJsonLd } from "@/lib/json-ld";

/**
 * Structured data, as one `<script type="application/ld+json">` for each object. What keeps a
 * value from breaking out of the tag is `serializeJsonLd` (lib/json-ld.ts).
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Array<Record<string, unknown>> }) {
  const items = Array.isArray(data) ? data : [data];
  return (
    <>
      {items.map((item, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(item) }}
        />
      ))}
    </>
  );
}
