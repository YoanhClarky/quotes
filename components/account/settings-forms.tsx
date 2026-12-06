"use client";

import { useActionState } from "react";

import { changePasswordAction, deleteAccountAction, updateNameAction, type AuthState } from "@/app/account-actions";
import type { Locale } from "@/lib/i18n/config";

import { Field, inputClass } from "../create/controls";

const buttonClass = "inline-flex h-12 items-center justify-center bg-fg px-6 text-base font-semibold text-bg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60";
const dangerClass = "inline-flex h-12 items-center justify-center border border-accent px-6 text-base font-semibold text-accent hover:bg-accent hover:text-on-accent disabled:cursor-not-allowed disabled:opacity-60";

function Answer({ state }: { state: AuthState }) {
  if (state?.error) {
    return (
      <p role="alert" className="border border-accent px-3 py-2.5 text-[0.9375rem] text-accent">
        {state.error}
      </p>
    );
  }
  return state?.notice ? (
    <p role="status" className="border border-line bg-sunken px-3 py-2.5 text-[0.9375rem]">
      {state.notice}
    </p>
  ) : null;
}

export function NameForm({ lang, name, labels }: { lang: Locale; name: string; labels: { name: string; save: string; working: string } }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(updateNameAction, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <Answer state={state} />
      <Field label={labels.name} htmlFor="settings-name">
        <input id="settings-name" name="name" required maxLength={60} autoComplete="name" defaultValue={state?.values?.name ?? name} className={inputClass} />
      </Field>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? labels.working : labels.save}
      </button>
    </form>
  );
}

export function PasswordForm({
  lang,
  labels,
}: {
  lang: Locale;
  labels: { current: string; next: string; hint: string; submit: string; working: string };
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(changePasswordAction, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <Answer state={state} />
      <Field label={labels.current} htmlFor="settings-current">
        <input id="settings-current" name="current" type="password" required autoComplete="current-password" maxLength={256} className={inputClass} />
      </Field>
      <Field label={labels.next} htmlFor="settings-new">
        <input id="settings-new" name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" className={inputClass} />
        <p className="mt-2 text-sm text-muted">{labels.hint}</p>
      </Field>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? labels.working : labels.submit}
      </button>
    </form>
  );
}

export function DeleteAccountForm({
  lang,
  confirmMessage,
  labels,
}: {
  lang: Locale;
  confirmMessage: string;
  labels: { password: string; submit: string; working: string };
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(deleteAccountAction, null);
  return (
    <form
      action={action}
      className="space-y-4"
      onSubmit={(event) => {
        // The password is asked for too; this is the last "are you sure?".
        if (!window.confirm(confirmMessage)) event.preventDefault();
      }}
    >
      <input type="hidden" name="lang" value={lang} />
      <Answer state={state} />
      <Field label={labels.password} htmlFor="settings-delete">
        <input id="settings-delete" name="password" type="password" required autoComplete="current-password" maxLength={256} className={inputClass} />
      </Field>
      <button type="submit" disabled={pending} className={dangerClass}>
        {pending ? labels.working : labels.submit}
      </button>
    </form>
  );
}
