import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The home-screen icon on iOS: the mark of the logo, in cream on the accent colour. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#a8412a" }}>
        <svg width="112" height="112" viewBox="0 3 32 22" fill="#faf8f3">
          <path d="M7.4 5.5h6.6l-2.9 12.2a1.6 1.6 0 0 1-1.55 1.2H7.3a1.6 1.6 0 0 1-1.55-2Z" />
          <path d="M18.4 5.5H25l-2.9 12.2a1.6 1.6 0 0 1-1.55 1.2H18.3a1.6 1.6 0 0 1-1.55-2Z" />
        </svg>
      </div>
    ),
    size,
  );
}
