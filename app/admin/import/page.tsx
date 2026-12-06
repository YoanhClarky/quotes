import type { Metadata } from "next";

import { requireAdmin } from "@/lib/admin/auth";

import { PageTitle } from "../_components/ui";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Importer" };
export const dynamic = "force-dynamic";

export default async function ImportPage() {
  await requireAdmin();

  return (
    <>
      <PageTitle eyebrow="Catalogue" title="Importer un fichier" />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <ImportForm />

        <aside className="space-y-6 text-[0.9375rem] leading-relaxed">
          <section>
            <h2 className="eyebrow">Le fichier</h2>
            <p className="mt-2">
              Un fichier CSV encodé en UTF-8, avec une première ligne qui nomme les colonnes. Les virgules, les points-virgules (Excel en français) et
              les tabulations sont reconnus. Un champ qui contient une virgule ou un saut de ligne se met entre guillemets.
            </p>
          </section>

          <section>
            <h2 className="eyebrow">Citations</h2>
            <p className="mt-2">
              Obligatoires : <code>text</code>, <code>author</code>, <code>theme</code>. L’auteur et le thème s’écrivent avec leur slug ou leur nom, dans
              n’importe quelle langue, sans souci d’accents ni de majuscules.
            </p>
            <p className="mt-2">
              Facultatives : <code>language</code>, <code>status</code> (draft, published), <code>added_at</code> (AAAA-MM-JJ), <code>translation_fr</code>{" "}
              (une colonne par langue : en, fr, es, pt, de, it, ar, zh), <code>source</code>, <code>source_reference</code>.
            </p>
          </section>

          <section>
            <h2 className="eyebrow">Auteurs</h2>
            <p className="mt-2">
              <code>name_en</code>, <code>years_en</code>, <code>description_en</code>, <code>category</code>. Facultatifs : <code>slug</code> (déduit du nom),
              et les mêmes colonnes pour chaque langue (<code>name_fr</code>, <code>years_fr</code>, <code>description_fr</code>...).
            </p>
          </section>

          <section>
            <h2 className="eyebrow">Thèmes</h2>
            <p className="mt-2">
              <code>name_en</code>, <code>description_en</code>. Facultatifs : <code>slug</code>, <code>category</code> (general par défaut) et les colonnes par langue.
            </p>
          </section>

          <section>
            <h2 className="eyebrow">Modèles à télécharger</h2>
            <ul className="mt-2 space-y-1">
              <li>
                <a className="font-semibold underline underline-offset-4" href="/api/admin/example?kind=quotes" download>
                  Citations
                </a>
              </li>
              <li>
                <a className="font-semibold underline underline-offset-4" href="/api/admin/example?kind=authors" download>
                  Auteurs
                </a>
              </li>
              <li>
                <a className="font-semibold underline underline-offset-4" href="/api/admin/example?kind=themes" download>
                  Thèmes
                </a>
              </li>
            </ul>
          </section>

          <section>
            <h2 className="eyebrow">Ce qui est garanti</h2>
            <ul className="mt-2 list-disc space-y-1 ps-5">
              <li>« Vérifier » ne change rien : c’est le même import, annulé à la fin.</li>
              <li>Tout ou rien : si la base refuse une ligne, aucune n’est écrite.</li>
              <li>Une citation déjà présente (même auteur, même langue, même texte) est ignorée : on peut réimporter un fichier sans doublon.</li>
              <li>Rien n’est jamais écrasé ni supprimé.</li>
              <li>Jusqu’à 10 Mo (environ 40 000 citations). Au-delà : <code>npm run db:import -- fichier.csv</code> sur le serveur.</li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
