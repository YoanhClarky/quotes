"use client";

import { useActionState } from "react";

import { forgotAction, loginAction, registerAction, resendAction, resetAction, verifyAction, type AuthState } from "@/app/account-actions";
import type { Locale } from "@/lib/i18n/config";

import { Field, inputClass } from "../create/controls";

/**
 * The forms of the accounts. Plain forms posting to Server Actions: they work before this script has
 * loaded, and show what the server answered, in the language of the page. A refused form comes
 * back with what was typed (never a password), so nothing has to be typed twice.
 */

const submitClass =
  "inline-flex h-12 w-full items-center justify-center bg-accent px-6 text-base font-semibold text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60";
const linkClass = "font-semibold text-fg underline underline-offset-4 hover:text-accent";

function Messages({ state }: { state: AuthState }) {
  return (
    <>
      {state?.error ? (
        <p role="alert" className="border border-accent px-3 py-2.5 text-[0.9375rem] text-accent">
          {state.error}
        </p>
      ) : null}
      {state?.notice ? (
        <p role="status" className="border border-line bg-sunken px-3 py-2.5 text-[0.9375rem]">
          {state.notice}
        </p>
      ) : null}
    </>
  );
}

function TextField({
  name,
  label,
  type = "text",
  autoComplete,
  defaultValue,
  hint,
  inputMode,
  minLength,
  maxLength,
  required = true,
  autoFocus,
}: {
  name: string;
  label: string;
  type?: string;
  autoComplete?: string;
  defaultValue?: string;
  hint?: string;
  inputMode?: "numeric" | "text" | "email";
  minLength?: number;
  maxLength?: number;
  required?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <Field label={label} htmlFor={name}>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        inputMode={inputMode}
        minLength={minLength}
        maxLength={maxLength}
        required={required}
        autoFocus={autoFocus}
        autoCapitalize="none"
        spellCheck={false}
        className={inputClass}
      />
      {hint ? <p className="mt-2 text-sm text-muted">{hint}</p> : null}
    </Field>
  );
}

export function LoginForm({
  lang,
  next,
  defaultEmail,
  labels,
  forgotHref,
  registerHref,
}: {
  lang: Locale;
  next: string | null;
  defaultEmail: string;
  labels: { email: string; password: string; submit: string; working: string; forgot: string; noAccount: string; createOne: string };
  forgotHref: string;
  registerHref: string;
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(loginAction, null);
  return (
    <form action={action} className="mt-8 space-y-5">
      <input type="hidden" name="lang" value={lang} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Messages state={state} />
      <TextField name="email" label={labels.email} type="email" autoComplete="username" inputMode="email" defaultValue={state?.values?.email ?? defaultEmail} maxLength={254} autoFocus />
      <TextField name="password" label={labels.password} type="password" autoComplete="current-password" maxLength={256} />
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? labels.working : labels.submit}
      </button>
      <p className="text-sm">
        <a href={forgotHref} className={linkClass}>
          {labels.forgot}
        </a>
      </p>
      <p className="text-sm text-muted">
        {labels.noAccount}{" "}
        <a href={registerHref} className={linkClass}>
          {labels.createOne}
        </a>
      </p>
    </form>
  );
}

export function RegisterForm({
  lang,
  labels,
  loginHref,
}: {
  lang: Locale;
  labels: { name: string; email: string; password: string; passwordHint: string; submit: string; working: string; haveAccount: string; signIn: string };
  loginHref: string;
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(registerAction, null);
  return (
    <form action={action} className="mt-8 space-y-5">
      <input type="hidden" name="lang" value={lang} />
      <Messages state={state} />
      <TextField name="name" label={labels.name} autoComplete="name" defaultValue={state?.values?.name} maxLength={60} autoFocus />
      <TextField name="email" label={labels.email} type="email" autoComplete="email" inputMode="email" defaultValue={state?.values?.email} maxLength={254} />
      <TextField name="password" label={labels.password} type="password" autoComplete="new-password" hint={labels.passwordHint} minLength={12} maxLength={256} />
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? labels.working : labels.submit}
      </button>
      <p className="text-sm text-muted">
        {labels.haveAccount}{" "}
        <a href={loginHref} className={linkClass}>
          {labels.signIn}
        </a>
      </p>
    </form>
  );
}

export function VerifyForm({
  lang,
  defaultEmail,
  refusedAtSignIn,
  labels,
}: {
  lang: Locale;
  defaultEmail: string;
  /** Sent here from the sign-in page because the address was never confirmed: the sentence that says so. */
  refusedAtSignIn: string | null;
  labels: { email: string; code: string; codeHint: string; submit: string; working: string; resend: string };
}) {
  const [state, verify, verifying] = useActionState<AuthState, FormData>(verifyAction, null);
  const [resent, resend, resending] = useActionState<AuthState, FormData>(resendAction, null);
  const email = state?.values?.email ?? resent?.values?.email ?? defaultEmail;
  return (
    <form action={verify} className="mt-8 space-y-5">
      <input type="hidden" name="lang" value={lang} />
      {refusedAtSignIn && !state?.error ? (
        <p role="status" className="border border-line bg-sunken px-3 py-2.5 text-[0.9375rem]">
          {refusedAtSignIn}
        </p>
      ) : null}
      <Messages state={state} />
      <Messages state={resent} />
      <TextField name="email" label={labels.email} type="email" autoComplete="email" inputMode="email" defaultValue={email} maxLength={254} />
      <TextField name="code" label={labels.code} autoComplete="one-time-code" inputMode="numeric" hint={labels.codeHint} maxLength={9} autoFocus={email !== ""} />
      <button type="submit" disabled={verifying || resending} className={submitClass}>
        {verifying ? labels.working : labels.submit}
      </button>
      <p className="text-sm">
        {/* The same form, sent to another action: the address is already typed, the code is not needed. */}
        <button type="submit" formAction={resend} formNoValidate disabled={verifying || resending} className={`${linkClass} disabled:opacity-60`}>
          {labels.resend}
        </button>
      </p>
    </form>
  );
}

export function ForgotForm({
  lang,
  labels,
  resetHref,
  loginHref,
  backLabel,
}: {
  lang: Locale;
  labels: { email: string; submit: string; working: string; next: string };
  resetHref: string;
  loginHref: string;
  backLabel: string;
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(forgotAction, null);
  const email = state?.values?.email ?? "";
  return (
    <form action={action} className="mt-8 space-y-5">
      <input type="hidden" name="lang" value={lang} />
      <Messages state={state} />
      <TextField name="email" label={labels.email} type="email" autoComplete="username" inputMode="email" defaultValue={email} maxLength={254} autoFocus />
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? labels.working : labels.submit}
      </button>
      {state?.sent ? (
        <p className="text-sm">
          <a href={`${resetHref}?email=${encodeURIComponent(email.trim().toLowerCase())}`} className={linkClass}>
            {labels.next}
          </a>
        </p>
      ) : null}
      <p className="text-sm">
        <a href={loginHref} className={linkClass}>
          {backLabel}
        </a>
      </p>
    </form>
  );
}

export function ResetForm({
  lang,
  defaultEmail,
  labels,
}: {
  lang: Locale;
  defaultEmail: string;
  labels: { email: string; code: string; codeHint: string; newPassword: string; passwordHint: string; submit: string; working: string };
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(resetAction, null);
  return (
    <form action={action} className="mt-8 space-y-5">
      <input type="hidden" name="lang" value={lang} />
      <Messages state={state} />
      <TextField name="email" label={labels.email} type="email" autoComplete="username" inputMode="email" defaultValue={state?.values?.email ?? defaultEmail} maxLength={254} />
      <TextField name="code" label={labels.code} autoComplete="one-time-code" inputMode="numeric" hint={labels.codeHint} maxLength={9} autoFocus={defaultEmail !== ""} />
      <TextField name="password" label={labels.newPassword} type="password" autoComplete="new-password" hint={labels.passwordHint} minLength={12} maxLength={256} />
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? labels.working : labels.submit}
      </button>
    </form>
  );
}
