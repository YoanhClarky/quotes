import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { adminEnabled, adminReady, currentAdmin } from "@/lib/admin/auth";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentAdmin()) redirect("/admin");
  const ready = await adminReady();

  return (
    <div className="mx-auto max-w-md pt-6 sm:pt-12">
      <p className="eyebrow">Accès réservé</p>
      <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight sm:text-4xl">Connexion</h1>
      {!adminEnabled() && (
        <p role="alert" className="mt-6 border-s-4 border-accent bg-sunken px-4 py-3">
          L’administration est désactivée : aucune base de données n’est configurée (DATABASE_URL).
        </p>
      )}
      {adminEnabled() && !ready && (
        <p role="alert" className="mt-6 border-s-4 border-accent bg-sunken px-4 py-3">
          Les tables d’administration n’existent pas encore dans la base. Sur le serveur, lancez <code>npm run db:migrate</code>, puis{" "}
          <code>npm run admin -- create votre@email</code> pour créer le premier compte.
        </p>
      )}
      {ready && <LoginForm />}
      <p className="mt-8 text-sm text-muted">
        Les comptes se créent sur le serveur, avec la commande <code>npm run admin -- create</code>. Il n’y a pas d’inscription.
      </p>
    </div>
  );
}
