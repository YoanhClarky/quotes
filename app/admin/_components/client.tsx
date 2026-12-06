"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { inputClass } from "./ui";

/**
 * The small interactive pieces of the back office. Everything else is a plain server-rendered
 * page and form, so the console works, slowly, even before this script has loaded.
 */

/** A submit button that asks "are you sure?" first: for anything that deletes. */
export function ConfirmButton({ message, className, children, name, value }: { message: string; className: string; children: ReactNode; name?: string; value?: string }) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={className}
      onClick={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      {children}
    </button>
  );
}

/** The checkbox in a table header that ticks every `ids` checkbox of the form. */
export function SelectAll({ label }: { label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      className="size-4 accent-[var(--accent)]"
      onChange={(event) => {
        const form = event.currentTarget.form;
        if (!form) return;
        for (const box of form.querySelectorAll<HTMLInputElement>('input[name="ids"]')) box.checked = event.currentTarget.checked;
      }}
    />
  );
}

interface LookupItem {
  slug: string;
  label: string;
  hint: string;
}

/**
 * Picks an author or a theme by typing part of a name in any language. What the form sends is the
 * slug, in a hidden field: the visible text is only for the person, so a name typed without choosing
 * from the list sends nothing and the server asks for a choice.
 */
export function EntityPicker({
  name,
  kind,
  initial,
  placeholder,
  invalid,
  required,
  remember = false,
}: {
  name: string;
  kind: "authors" | "themes";
  initial: { slug: string; label: string } | null;
  placeholder: string;
  invalid?: boolean;
  required?: boolean;
  /** Also send the chosen label (), so a form that fails validation can show the choice again. */
  remember?: boolean;
}) {
  const listId = useId();
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [label, setLabel] = useState(initial?.label ?? "");
  const [text, setText] = useState(initial ? `${initial.label} (${initial.slug})` : "");
  const [items, setItems] = useState<LookupItem[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  function search(query: string) {
    clearTimeout(timer.current);
    if (query.trim().length < 1) {
      setItems([]);
      setOpen(false);
      return;
    }
    timer.current = setTimeout(async () => {
      const ticket = ++latest.current;
      try {
        const response = await fetch(`/api/admin/lookup?kind=${kind}&q=${encodeURIComponent(query.trim())}`, { credentials: "same-origin" });
        if (!response.ok) throw new Error(String(response.status));
        const body: { data: LookupItem[] } = await response.json();
        if (ticket !== latest.current) return;
        setFailed(false);
        setItems(body.data);
        setActive(-1);
        setOpen(true);
      } catch {
        if (ticket === latest.current) setFailed(true);
      }
    }, 200);
  }

  function choose(item: LookupItem) {
    setSlug(item.slug);
    setLabel(item.label);
    setText(`${item.label} (${item.slug})`);
    setOpen(false);
    setItems([]);
  }

  return (
    <div className="relative">
      <input type="hidden" name={name} value={slug} />
      {remember && <input type="hidden" name={`${name}_label`} value={label} />}
      <input
        id={name}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? `${name}-error` : undefined}
        autoComplete="off"
        required={required}
        value={text}
        placeholder={placeholder}
        className={inputClass}
        onChange={(event) => {
          setText(event.target.value);
          setSlug("");
          setLabel("");
          search(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && items.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActive((current) => (current + 1) % items.length);
          } else if (event.key === "ArrowUp" && items.length > 0) {
            event.preventDefault();
            setActive((current) => (current <= 0 ? items.length - 1 : current - 1));
          } else if (event.key === "Enter" && open && active >= 0) {
            event.preventDefault();
            choose(items[active]);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
      />
      {slug !== "" && <p className="mt-1 text-xs text-muted">Choisi : {slug}</p>}
      {slug === "" && text.trim() !== "" && !open && <p className="mt-1 text-xs text-muted">Choisissez une entrée de la liste.</p>}
      {failed && <p className="mt-1 text-xs text-accent">La recherche a échoué : rechargez la page si cela continue.</p>}
      <ul
        id={listId}
        role="listbox"
        hidden={!open}
        className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-auto border border-fg bg-bg shadow-lg"
      >
        {items.length === 0 && open && <li className="px-3 py-2 text-sm text-muted">Aucun résultat.</li>}
        {items.map((item, index) => (
          <li
            key={item.slug}
            role="option"
            aria-selected={index === active}
            className={`flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-[0.9375rem] ${index === active ? "bg-fg text-bg" : "hover:bg-sunken"}`}
            onMouseDown={(event) => {
              event.preventDefault();
              choose(item);
            }}
          >
            <span>{item.label}</span>
            <span className={`text-xs ${index === active ? "text-bg" : "text-muted"}`}>
              {item.slug}
              {item.hint ? ` · ${item.hint}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
