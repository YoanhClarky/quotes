"use client";

import { useSyncExternalStore } from "react";

import { THEME_STORAGE_KEY, type ThemeChoice } from "@/lib/theme";

import { MoonIcon, SunIcon, SystemIcon } from "./icons";

const CHANGE_EVENT = "quotes-theme-change";

function readChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system"; // storage blocked: the page still follows the system setting
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function choose(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Not saved, but it still applies to this page below.
  }
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export interface ThemeToggleLabels {
  group: string;
  light: string;
  dark: string;
  system: string;
}

/**
 * Light, dark, or follow the system. Three real buttons, one of them pressed. The first render
 * (server and hydration) assumes "system"; the stored choice is read right after.
 */
export function ThemeToggle({ labels }: { labels: ThemeToggleLabels }) {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "system" as ThemeChoice);

  const options: Array<{ value: ThemeChoice; label: string; icon: React.ReactNode }> = [
    { value: "system", label: labels.system, icon: <SystemIcon width={18} height={18} /> },
    { value: "light", label: labels.light, icon: <SunIcon width={18} height={18} /> },
    { value: "dark", label: labels.dark, icon: <MoonIcon width={18} height={18} /> },
  ];

  // On a phone the three buttons would take a third of the header: one button shows the choice and goes to the next.
  const index = options.findIndex((option) => option.value === choice);
  const now = options[index];
  const next = options[(index + 1) % options.length];

  return (
    <>
      <button
        type="button"
        aria-label={`${labels.group}: ${now.label}`}
        title={`${labels.group}: ${now.label}`}
        onClick={() => choose(next.value)}
        className="flex size-10 items-center justify-center border border-line text-fg hover:border-fg sm:hidden"
      >
        {now.icon}
      </button>
      <div role="group" aria-label={labels.group} className="hidden h-10 items-stretch border border-line sm:flex">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={choice === option.value}
            aria-label={option.label}
            title={option.label}
            onClick={() => choose(option.value)}
            className="flex w-10 items-center justify-center text-muted hover:text-fg aria-pressed:bg-fg aria-pressed:text-bg"
          >
            {option.icon}
          </button>
        ))}
      </div>
    </>
  );
}
