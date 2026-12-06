"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Everything the browser side of the app needs, in one place: registering the service worker, catching the
 * browser's offer to install the site, and knowing whether the site already runs as an app.
 *
 * Browsers differ. Chrome and Edge (Android and desktop) offer the install themselves, as an event that
 * is caught here and played when the visitor presses the button. Safari on iPhone and iPad has no such
 * event: the only way is Share, then Add to Home Screen, so the button there shows that instruction.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface InstallState {
  /** Opened from the home screen: there is nothing to install. */
  standalone: boolean;
  /** The browser offered to install and the offer has not been used. */
  canPrompt: boolean;
  /** Safari on an Apple phone or tablet, where installing is a manual gesture. */
  ios: boolean;
}

const SERVER_STATE: InstallState = { standalone: false, canPrompt: false, ios: false };

let deferred: InstallPromptEvent | null = null;
let current: InstallState = SERVER_STATE;
const listeners = new Set<() => void>();

function detectStandalone(): boolean {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: minimal-ui)").matches || navigatorWithStandalone.standalone === true;
}

function detectIos(): boolean {
  const ua = navigator.userAgent;
  // An iPad asks for the desktop site and says "Macintosh", but has a touch screen.
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function recompute(): void {
  const next: InstallState = { standalone: detectStandalone(), canPrompt: deferred !== null, ios: detectIos() };
  if (next.standalone === current.standalone && next.canPrompt === current.canPrompt && next.ios === current.ios) return;
  current = next;
  for (const listener of listeners) listener();
}

let started = false;
function start(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // the visitor decides when, with a button of ours
    deferred = event as InstallPromptEvent;
    recompute();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    recompute();
  });
  window.matchMedia("(display-mode: standalone)").addEventListener("change", recompute);
  recompute();
}

function subscribe(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The install state, safe to render on the server (nothing to offer there) and filled in right after hydration. */
export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, () => current, () => SERVER_STATE);
}

/** Plays the browser's install offer. Resolves once the visitor has answered it. */
export async function promptInstall(): Promise<void> {
  const offer = deferred;
  if (!offer) return;
  deferred = null; // an offer can be played once
  recompute();
  await offer.prompt();
  await offer.userChoice.catch(() => undefined);
}

/**
 * Registers the service worker and starts listening for the install offer, as early as the page allows
 * (the browser fires the offer once, soon after load). Renders nothing. Production only: in development a
 * worker would keep serving old files.
 */
export function PwaStart() {
  useEffect(() => {
    start();
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Not fatal: the site works the same without it.
    });
  }, []);
  return null;
}

export interface InstallLabels {
  install: string;
  /** What to do on an Apple phone or tablet, where the browser has no install button. */
  ios: string;
  installed: string;
}

/**
 * The install control. A button where the browser offers it, the Apple instruction where it does not,
 * a note once installed, and nothing in a browser that cannot install the site at all (no noise there).
 */
export function InstallControl({ labels, className, buttonClassName, showInstalled = false }: { labels: InstallLabels; className?: string; buttonClassName?: string; showInstalled?: boolean }) {
  const state = useInstallState();
  if (state.standalone) return showInstalled ? <p className={className}>{labels.installed}</p> : null;
  if (state.canPrompt) {
    return (
      <button type="button" onClick={() => void promptInstall()} className={buttonClassName}>
        {labels.install}
      </button>
    );
  }
  if (state.ios) return <p className={className}>{labels.ios}</p>;
  return null;
}

/**
 * The profile page's block about the app: its title, what installing gives, and the control. In a browser
 * that cannot install the site at all the whole block is left out, rather than a title with nothing under it.
 */
export function InstallSection({ title, text, labels, headingClassName, textClassName, buttonClassName, className }: { title: string; text: string; labels: InstallLabels; headingClassName?: string; textClassName?: string; buttonClassName?: string; className?: string }) {
  const state = useInstallState();
  if (!state.standalone && !state.canPrompt && !state.ios) return null;
  return (
    <section aria-labelledby="settings-app" className={className}>
      <h2 id="settings-app" className={headingClassName}>
        {title}
      </h2>
      {state.standalone ? null : <p className={textClassName}>{text}</p>}
      <InstallControl labels={labels} className={textClassName} buttonClassName={buttonClassName} showInstalled />
    </section>
  );
}
