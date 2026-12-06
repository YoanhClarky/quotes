/**
 * The one-line messages shown after an action. An action redirects with a short code in the address
 * (`?ok=quote_saved`), never with text: a link someone crafts can then only ever show one of these
 * sentences, not words of their own.
 */
const OK: Record<string, (n: number) => string> = {
  quote_created: () => "Citation ajoutée.",
  quote_saved: () => "Citation enregistrée.",
  quotes_published: (n) => `${n} citation${n > 1 ? "s" : ""} publiée${n > 1 ? "s" : ""}.`,
  quotes_draft: (n) => `${n} citation${n > 1 ? "s" : ""} remise${n > 1 ? "s" : ""} en brouillon.`,
  quotes_archived: (n) => `${n} citation${n > 1 ? "s" : ""} archivée${n > 1 ? "s" : ""}.`,
  quotes_deleted: (n) => `${n} citation${n > 1 ? "s" : ""} supprimée${n > 1 ? "s" : ""}.`,
  author_created: () => "Auteur ajouté.",
  author_saved: () => "Auteur enregistré.",
  author_deleted: () => "Auteur supprimé.",
  theme_created: () => "Thème ajouté.",
  theme_saved: () => "Thème enregistré.",
  theme_deleted: () => "Thème supprimé.",
  creation_taken_down: () => "Lien public retiré.",
  review_published: () => "Avis publié sur la page d'accueil.",
  review_hidden: () => "Avis masqué : il n'est pas affiché.",
  review_pending: () => "Avis remis à traiter.",
  review_deleted: () => "Avis supprimé.",
};

const ERRORS: Record<string, string> = {
  author_in_use: "Cet auteur a des citations : déplacez-les ou supprimez-les d'abord.",
  theme_in_use: "Ce thème a des citations : déplacez-les ou supprimez-les d'abord.",
  gone: "Cet élément n'existe plus.",
  nothing_selected: "Aucune citation n'était cochée.",
  creation_gone: "Ce lien public n'existe plus.",
  review_gone: "Cet avis n'existe plus.",
  review_no_comment: "Cet avis n'a pas de commentaire : seules des étoiles, rien à afficher. Il ne peut pas être publié.",
};

export function flashMessage(ok: string, err: string, n: string): { tone: "ok" | "error"; text: string } | null {
  // Own properties only: "constructor" and "toString" are on every object, and are not messages.
  if (Object.hasOwn(ERRORS, err)) return { tone: "error", text: ERRORS[err] };
  const count = Number.parseInt(n, 10);
  if (Object.hasOwn(OK, ok)) return { tone: "ok", text: OK[ok](Number.isInteger(count) && count >= 0 ? count : 0) };
  return null;
}
