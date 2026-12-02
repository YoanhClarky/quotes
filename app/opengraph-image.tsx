import { ImageResponse } from "next/og";

import { OG_HEIGHT, OG_WIDTH } from "@/lib/seo";
import { DEFAULT_SITE_URL } from "@/lib/site";

export const alt = "Quotes";
export const size = { width: OG_WIDTH, height: OG_HEIGHT };
export const contentType = "image/png";

/**
 * The share image, one for every language: the mark, the name and the address. It carries no
 * translated text on purpose. The generator only ships a Latin font, so Arabic or Chinese text
 * would come out as empty boxes, and a picture that is the same everywhere is recognised faster.
 */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#ffffff",
          color: "#0a0a0a",
          padding: "84px 96px",
        }}
      >
        <svg width="200" height="150" viewBox="3 3 26 18" fill="#d61f4b">
          <path d="M7.4 5.5h6.6l-2.9 12.2a1.6 1.6 0 0 1-1.55 1.2H7.3a1.6 1.6 0 0 1-1.55-2Z" />
          <path d="M18.4 5.5H25l-2.9 12.2a1.6 1.6 0 0 1-1.55 1.2H18.3a1.6 1.6 0 0 1-1.55-2Z" />
        </svg>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 168, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1 }}>Quotes</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 36 }}>
            <div style={{ width: 64, height: 4, background: "#d61f4b", marginRight: 24 }} />
            <div style={{ fontSize: 36, color: "#52525b" }}>{new URL(DEFAULT_SITE_URL).host}</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
