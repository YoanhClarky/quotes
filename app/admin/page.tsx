import Link from "next/link";

import { requireAdmin } from "@/lib/admin/auth";
import { dashboardStats } from "@/lib/admin/catalogue";
import { readSecurityFacts, securityNotices } from "@/lib/admin/security";
import { visitorStats } from "@/lib/admin/visitors";
import { reviewStats } from "@/lib/account/reviews";
import { activityReady, activitySummary, parsePeriodRequest, unseenCount } from "@/lib/visual/activity";
import { getPool } from "@/lib/db/pool";

import { Notice, PageTitle, primaryButton, secondaryButton } from "./_components/ui";

export const dynamic = "force-dynamic";

const ACTIONS: Record<string, string> = {
  login: "Connexion",
  logout: "Déconnexion",
  login_failed: "Connexion refusée",
  account_created: "Compte créé",
  password_changed: "Mot de passe changé",
  totp_changed: "Double facteur changé",
  secrets_sealed: "Doubles facteurs chiffrés",
  quote_created: "Citation ajoutée",
  quote_updated: "Citation modifiée",
  quotes_publish: "Citations publiées",
  quotes_draft: "Citations remises en brouillon",
  quotes_archive: "Citations archivées",
  quotes_delete: "Citations supprimées",
  author_created: "Auteur ajouté",
  author_updated: "Auteur modifié",
  author_deleted: "Auteur supprimé",
  theme_created: "Thème ajouté",
  theme_updated: "Thème modifié",
  theme_deleted: "Thème supprimé",
  import: "Import de fichier",
  creation_taken_down: "Lien public retiré",
  review_published: "Avis publié sur l'accueil",
  review_hidden: "Avis masqué",
  review_pending: "Avis remis à traiter",
  review_deleted: "Avis supprimé",
};

const when = new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" });

export default async function DashboardPage() {
  const admin = await requireAdmin();
  const [stats, visitors, reviews] = await Promise.all([dashboardStats(getPool()), visitorStats(getPool()), reviewStats(getPool())]);
  const today = (await activityReady(getPool())) ? await activitySummary(getPool(), parsePeriodRequest({ period: "today" })) : null;
  const unseen = today ? await unseenCount(getPool(), admin.email) : 0;
  const notices = securityNotices(await readSecurityFacts(getPool()));

  const cards = [
    { label: "Publiées", value: stats.quotes.published, href: "/admin/quotes?status=published" },
    { label: "Brouillons", value: stats.quotes.draft, href: "/admin/quotes?status=draft" },
    { label: "Archivées", value: stats.quotes.archived, href: "/admin/quotes?status=archived" },
    { label: "Auteurs", value: stats.authors, href: "/admin/authors" },
    { label: "Thèmes", value: stats.themes, href: "/admin/themes" },
  ];

  return (
    <>
      <PageTitle eyebrow="Administration" title="Tableau de bord">
        <Link href="/admin/quotes/new" className={primaryButton} prefetch={false}>
          Ajouter une citation
        </Link>
        <Link href="/admin/import" className={secondaryButton} prefetch={false}>
          Importer un fichier
        </Link>
      </PageTitle>

      {notices.map((notice) => (
        <Notice key={notice.id} tone="error">
          <strong>Sécurité. </strong>
          {notice.text}
          {notice.details.length > 0 && (
            <span className="mt-2 block text-muted">
              {notice.details.map((detail) => (
                <span key={detail} className="block">
                  {detail}
                </span>
              ))}
            </span>
          )}
          <span className="mt-2 block">
            À faire sur le serveur : <code className="font-mono text-[0.875rem]">{notice.fix}</code>
          </span>
        </Notice>
      ))}

      <ul className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((card) => (
          <li key={card.label} className="bg-bg">
            <Link href={card.href} prefetch={false} className="block p-5 hover:bg-sunken">
              <span className="block font-serif text-4xl font-medium tabular-nums">{card.value.toLocaleString("fr")}</span>
              <span className="mt-1 block text-sm text-muted">{card.label}</span>
            </Link>
          </li>
        ))}
      </ul>

      {visitors && (
        <ul className="mt-px grid grid-cols-2 gap-px border border-t-0 border-line bg-line sm:grid-cols-4">
          {[
            { label: "Visiteurs inscrits", value: visitors.visitors, href: null },
            { label: "Adresses confirmées", value: visitors.confirmed, href: null },
            { label: "Créations enregistrées", value: visitors.creations, href: null },
            { label: "Liens publics", value: visitors.publicLinks, href: "/admin/creations" },
          ].map((card) => (
            <li key={card.label} className="bg-bg">
              {card.href ? (
                <Link href={card.href} prefetch={false} className="block p-5 hover:bg-sunken">
                  <span className="block font-serif text-3xl font-medium tabular-nums">{card.value.toLocaleString("fr")}</span>
                  <span className="mt-1 block text-sm text-muted">{card.label}</span>
                </Link>
              ) : (
                <div className="p-5">
                  <span className="block font-serif text-3xl font-medium tabular-nums">{card.value.toLocaleString("fr")}</span>
                  <span className="mt-1 block text-sm text-muted">{card.label}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {today && (
        <ul className="mt-px grid grid-cols-2 gap-px border border-t-0 border-line bg-line sm:grid-cols-3">
          {[
            { label: "Visuels téléchargés aujourd'hui", value: today.totals.download },
            { label: "Visuels enregistrés aujourd'hui", value: today.totals.save },
            { label: "Nouveaux depuis votre dernière visite", value: unseen },
          ].map((card) => (
            <li key={card.label} className="bg-bg">
              <Link href="/admin/activity" prefetch={false} className="block p-5 hover:bg-sunken">
                <span className="block font-serif text-3xl font-medium tabular-nums">{card.value.toLocaleString("fr")}</span>
                <span className="mt-1 block text-sm text-muted">{card.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {reviews && reviews.total > 0 && (
        <ul className="mt-px grid grid-cols-2 gap-px border border-t-0 border-line bg-line sm:grid-cols-4">
          {[
            { label: "Avis à traiter", value: reviews.pending.toLocaleString("fr"), href: "/admin/reviews?status=pending" },
            { label: "Avis publiés sur l'accueil", value: reviews.published.toLocaleString("fr"), href: "/admin/reviews?status=published" },
            { label: "Avis reçus", value: reviews.total.toLocaleString("fr"), href: "/admin/reviews?status=all" },
            { label: "Note moyenne, tous les avis", value: reviews.average === null ? "–" : `${reviews.average.toLocaleString("fr", { minimumFractionDigits: 1, maximumFractionDigits: 2 })} / 5`, href: "/admin/reviews?status=all" },
          ].map((card) => (
            <li key={card.label} className="bg-bg">
              <Link href={card.href} prefetch={false} className="block p-5 hover:bg-sunken">
                <span className="block font-serif text-3xl font-medium tabular-nums">{card.value}</span>
                <span className="mt-1 block text-sm text-muted">{card.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {stats.quotes.draft > 0 && (
        <p className="mt-6 text-[0.9375rem]">
          {stats.quotes.draft.toLocaleString("fr")} brouillon{stats.quotes.draft > 1 ? "s" : ""} en attente :{" "}
          <Link href="/admin/quotes?status=draft" prefetch={false} className="font-semibold underline underline-offset-4">
            relire et publier
          </Link>
          . Seules les citations publiées apparaissent sur le site.
        </p>
      )}

      <section className="mt-12">
        <h2 className="eyebrow">Activité récente</h2>
        {stats.recent.length === 0 ? (
          <p className="mt-3 text-muted">Rien pour l’instant.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {stats.recent.map((entry, index) => (
              <li key={`${entry.at.toISOString()}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 text-[0.9375rem]">
                <span className="font-semibold">{ACTIONS[entry.action] ?? entry.action}</span>
                <span className="text-muted">
                  {entry.adminEmail ?? "système"}
                  {entry.target ? ` · ${entry.target}` : ""} · {when.format(entry.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
