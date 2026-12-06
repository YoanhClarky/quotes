"use client";

import { useEffect, useId, useRef, useState } from "react";

import { columnPath, niceMax } from "@/lib/visual/chart";

export interface ChartBucket {
  /** On the axis: "6 déc.". */
  short: string;
  /** In the tooltip: "samedi 6 décembre 2026". */
  long: string;
  save: number;
  download: number;
}

export interface ChartLabels {
  download: string;
  save: string;
  /** Names the chart for a screen reader: "Visuels par jour". */
  title: string;
  /** "{n} visuels" style total line is built by the caller; the tooltip only needs the two names. */
  total: string;
}

const HEIGHT = 260;
const MARGIN = { top: 12, right: 8, bottom: 30, left: 38 };
const BAR_MAX = 24;
const GAP = 2;
const TOOLTIP_WIDTH = 176;

/**
 * Visuals saved and downloaded over time: stacked columns, one per day, week or month. Drawn in SVG at the
 * real width of its box (so the text is always the size it was drawn at), with its geometry in attributes and
 * its colours in classes, because the site's policy allows no inline style. Hover or arrow keys give every
 * series at that column in one tooltip; the table under the chart (page.tsx) carries every value for those
 * who do not use either.
 */
export function ActivityChart({ buckets, labels }: { buckets: ChartBucket[]; labels: ChartLabels }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const describe = useId();

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(240, Math.floor(element.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const largest = Math.max(0, ...buckets.map((bucket) => bucket.save + bucket.download));
  const { max, step } = niceMax(largest);
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const slot = plotWidth / Math.max(1, buckets.length);
  const barWidth = Math.max(1, Math.min(BAR_MAX, slot - GAP));
  const y = (value: number) => MARGIN.top + plotHeight - (value / max) * plotHeight;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, index) => index * step);
  // About six labels along the axis, never so many that they touch.
  const every = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(plotWidth / 70))));

  const current = active === null ? null : buckets[active];
  const centre = (index: number) => MARGIN.left + slot * index + slot / 2;
  const tooltipX = current === null || active === null ? 0 : Math.min(Math.max(centre(active) - TOOLTIP_WIDTH / 2, 2), width - TOOLTIP_WIDTH - 2);

  function onKeyDown(event: React.KeyboardEvent) {
    const last = buckets.length - 1;
    const moves: Record<string, number> = { ArrowRight: (active ?? -1) + 1, ArrowLeft: (active ?? last + 1) - 1, Home: 0, End: last };
    if (!(event.key in moves)) {
      if (event.key === "Escape") setActive(null);
      return;
    }
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, moves[event.key])));
  }

  return (
    <div ref={box} className="w-full">
      <div
        tabIndex={0}
        role="group"
        aria-label={labels.title}
        aria-describedby={describe}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
      >
        <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="presentation" className="block touch-pan-y select-none" onPointerLeave={() => setActive(null)}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} strokeWidth={1} className="stroke-line" />
              <text x={MARGIN.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" fontSize={11} className="fill-muted">
                {tick}
              </text>
            </g>
          ))}

          {active !== null ? <rect x={MARGIN.left + slot * active} y={MARGIN.top} width={slot} height={plotHeight} className="fill-sunken" /> : null}

          {buckets.map((bucket, index) => {
            const x = centre(index) - barWidth / 2;
            const downloadHeight = (bucket.download / max) * plotHeight;
            const saveHeight = (bucket.save / max) * plotHeight;
            const baseline = MARGIN.top + plotHeight;
            // A 2 px gap of the surface between the two segments, not a stroke around them.
            const saveShown = Math.max(0, saveHeight - (bucket.download > 0 ? GAP : 0));
            return (
              <g key={index}>
                {bucket.download > 0 ? (
                  bucket.save > 0 ? (
                    <rect x={x} y={baseline - downloadHeight} width={barWidth} height={downloadHeight} className="fill-(--chart-download)" />
                  ) : (
                    <path d={columnPath(x, baseline - downloadHeight, barWidth, downloadHeight)} className="fill-(--chart-download)" />
                  )
                ) : null}
                {bucket.save > 0 ? <path d={columnPath(x, baseline - downloadHeight - saveHeight, barWidth, Math.max(1, saveShown))} className="fill-(--chart-save)" /> : null}
                {index % every === 0 ? (
                  <text x={centre(index)} y={HEIGHT - 8} textAnchor="middle" fontSize={11} className="fill-muted">
                    {bucket.short}
                  </text>
                ) : null}
                {/* The hit area is the whole column of the chart, far bigger than the mark. */}
                <rect x={MARGIN.left + slot * index} y={MARGIN.top} width={slot} height={plotHeight} fill="transparent" onPointerEnter={() => setActive(index)} onPointerMove={() => setActive(index)} onClick={() => setActive(index)} />
              </g>
            );
          })}
          <line x1={MARGIN.left} x2={width - MARGIN.right} y1={MARGIN.top + plotHeight} y2={MARGIN.top + plotHeight} strokeWidth={1} className="stroke-muted" />

          {current !== null && active !== null ? (
            <g transform={`translate(${tooltipX} ${MARGIN.top + 4})`} pointerEvents="none">
              <rect width={TOOLTIP_WIDTH} height={86} className="fill-bg stroke-line" strokeWidth={1} />
              <text x={10} y={20} fontSize={12} className="fill-muted">
                {current.long}
              </text>
              {[
                { key: "download", name: labels.download, value: current.download, color: "stroke-(--chart-download)" },
                { key: "save", name: labels.save, value: current.save, color: "stroke-(--chart-save)" },
              ].map((row, rowIndex) => (
                <g key={row.key} transform={`translate(10 ${42 + rowIndex * 20})`}>
                  <line x1={0} x2={12} y1={-4} y2={-4} strokeWidth={3} className={row.color} />
                  <text x={20} y={0} fontSize={14} fontWeight={700} className="fill-fg">
                    {row.value}
                  </text>
                  <text x={20 + String(row.value).length * 9 + 8} y={0} fontSize={12} className="fill-muted">
                    {row.name}
                  </text>
                </g>
              ))}
            </g>
          ) : null}
        </svg>
      </div>
      <p id={describe} className="sr-only" aria-live="polite">
        {current ? `${current.long} : ${current.download} ${labels.download}, ${current.save} ${labels.save}` : labels.total}
      </p>
    </div>
  );
}
