"use client";

import { useEffect, useRef } from "react";

import { InstallControl, promptInstall, useInstallState, type InstallLabels } from "./pwa";

export interface AccountMenuLabels {
  /** The name of the button that opens the menu, for screen readers. */
  menu: string;
  signedInAs: string;
  creations: string;
  profile: string;
  /** Rate the site. */
  review: string;
  install: InstallLabels;
}

/** The first letter of a name, capitalised: the person's mark on the button. */
function initialOf(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toLocaleUpperCase() : "?";
}

/**
 * The menu of a signed-in visitor: who they are, their creations, their profile, installing the app, and
 * signing out. A native `<details>` like the language menu: it opens without JavaScript, and the effect only
 * adds what a menu does (Escape and a click outside close it). The sign-out form is made on the server and
 * given here as `children`, so signing out is a plain form post that works without JavaScript too.
 */
export function AccountMenu({
  name,
  email,
  creationsHref,
  profileHref,
  reviewHref,
  current,
  labels,
  children,
}: {
  name: string;
  email: string;
  creationsHref: string;
  profileHref: string;
  reviewHref: string;
  /** Which of the pages of the menu is open, if one is. */
  current: "creations" | "profile" | "review" | null;
  labels: AccountMenuLabels;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const install = useInstallState();

  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    const close = () => details.removeAttribute("open");
    const onPointerDown = (event: PointerEvent) => {
      if (details.open && event.target instanceof Node && !details.contains(event.target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && details.open) {
        close();
        details.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const item = "flex min-h-12 w-full items-center px-4 text-start text-[0.9375rem] text-fg hover:bg-sunken aria-[current=page]:font-semibold aria-[current=page]:text-accent";

  return (
    // On a phone the panel hangs from the header (the sticky header is the nearest positioned ancestor) and spans the
    // screen with a margin; from sm up it hangs from the button, like the language menu.
    <details ref={ref} className="group sm:relative">
      <summary
        aria-label={labels.menu}
        className="flex size-10 cursor-pointer list-none items-center justify-center border border-line text-fg hover:border-fg group-open:border-fg [&::-webkit-details-marker]:hidden"
      >
        <span aria-hidden="true" className="grid size-7 place-items-center bg-accent text-sm font-semibold leading-none text-on-accent">
          {initialOf(name)}
        </span>
      </summary>
      <div className="absolute inset-x-3 top-full z-20 border border-line bg-bg sm:inset-x-auto sm:end-0 sm:mt-2 sm:w-72">
        <div className="border-b border-line px-4 py-3">
          <p className="text-sm text-muted">{labels.signedInAs}</p>
          <p className="mt-0.5 break-words text-[0.9375rem] font-semibold leading-snug">{name}</p>
          <p className="break-all text-sm text-muted">{email}</p>
        </div>
        <ul>
          <li>
            <a href={creationsHref} aria-current={current === "creations" ? "page" : undefined} className={item}>
              {labels.creations}
            </a>
          </li>
          <li>
            <a href={profileHref} aria-current={current === "profile" ? "page" : undefined} className={item}>
              {labels.profile}
            </a>
          </li>
          <li>
            <a href={reviewHref} aria-current={current === "review" ? "page" : undefined} className={item}>
              {labels.review}
            </a>
          </li>
          {install.canPrompt ? (
            <li>
              <button
                type="button"
                className={item}
                onClick={() => {
                  ref.current?.removeAttribute("open");
                  void promptInstall();
                }}
              >
                {labels.install.install}
              </button>
            </li>
          ) : install.ios && !install.standalone ? (
            <li className="px-4 py-3 text-sm text-muted">
              <InstallControl labels={labels.install} />
            </li>
          ) : null}
        </ul>
        <div className="border-t border-line">{children}</div>
      </div>
    </details>
  );
}
