"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * How many visuals saved or downloaded the administrator has not seen yet, next to "Activité" in the menu. The
 * page gives the number it knew when it was drawn; this asks again at once, again whenever the administrator goes
 * to another page (the activity page marks everything seen as it is drawn, and the menu is not drawn again), and
 * every 45 seconds while the tab is in view, so a back office left open tells of what happens without a reload.
 * Nothing shows at zero.
 */
export function ActivityBadge({ initial }: { initial: number }) {
  const [count, setCount] = useState(initial);
  const path = usePathname();

  useEffect(() => {
    let stopped = false;
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/admin/activity", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as { unseen?: unknown };
        if (!stopped && typeof body.unseen === "number") setCount(body.unseen);
      } catch {
        // A network blip: the number stays what it was.
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 45_000);
    const onVisible = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [path]);

  if (count <= 0) return null;
  return (
    <span className="ms-1.5 inline-flex min-w-5 items-center justify-center bg-accent px-1.5 text-xs font-semibold leading-5 text-on-accent">
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{count} nouveau{count > 1 ? "x" : ""}</span>
    </span>
  );
}
