"use client";

import { useActionState } from "react";

import { loginAction, type FormState } from "../actions";
import { Field, inputClass, primaryButton } from "../_components/ui";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, null);

  return (
    <form action={action} className="mt-8 space-y-5" noValidate={false}>
      {state?.message && (
        <p role="alert" className="border-s-4 border-accent bg-sunken px-4 py-3 text-[0.9375rem]">
          {state.message}
        </p>
      )}
      <Field label="Adresse e-mail" name="email">
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
          defaultValue={state?.values?.email ?? ""}
          className={inputClass}
        />
      </Field>
      <Field label="Mot de passe" name="password">
        <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={256} className={inputClass} />
      </Field>
      <Field label="Code de l'application d'authentification" name="code" hint="Six chiffres. Laissez vide si votre compte n'a pas de double facteur.">
        <input
          id="code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{0,7}"
          maxLength={7}
          className={inputClass}
        />
      </Field>
      <button type="submit" disabled={pending} className={`${primaryButton} w-full`}>
        {pending ? "Connexion..." : "Se connecter"}
      </button>
    </form>
  );
}
