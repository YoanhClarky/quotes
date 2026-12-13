import { ART_HEIGHT, ART_WIDTH, topicArt } from "@/lib/topics/art";
import type { ThemeCategory } from "@/lib/quotes/types";

/**
 * The picture of a topic: a drawing of its own, worked out from its address and its category (see lib/topics/art.ts). It is
 * inline SVG, so it costs no request, needs nothing from another host and is sharp at every size. It fills the box it is put in
 * (the drawing is cropped, never stretched) and is decoration: the name of the topic is always beside it.
 */
export function TopicArt({ slug, category, className = "" }: { slug: string; category: ThemeCategory; className?: string }) {
  const art = topicArt(slug, category);
  const gradient = `topic-art-${slug}`;
  return (
    <svg
      viewBox={`0 0 ${ART_WIDTH} ${ART_HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className={`block h-full w-full ${className}`}
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={art.from} />
          <stop offset="1" stopColor={art.to} />
        </linearGradient>
      </defs>
      <rect width={ART_WIDTH} height={ART_HEIGHT} fill={`url(#${gradient})`} />
      {art.layers.map((layer, index) => (
        <path
          key={index}
          d={layer.d}
          fill={layer.fill ?? "none"}
          stroke={layer.stroke ?? "none"}
          strokeWidth={layer.strokeWidth}
          strokeLinecap="round"
          opacity={layer.opacity}
        />
      ))}
    </svg>
  );
}
