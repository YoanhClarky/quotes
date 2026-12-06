import type { ImportKind } from "./csv-import.ts";

/**
 * The sample files offered on the import page. They use authors and themes that exist in the
 * catalogue (slugs from data/), so a person can try one as it is and see lines go through.
 * Each starts with a byte-order mark: it is what makes Excel read the accents as UTF-8.
 */
const BOM = String.fromCharCode(0xfeff);

const QUOTES = `text,author,theme,language,translation_fr,source,source_reference,status,added_at
"Imagination is more important than knowledge.",Albert Einstein,wisdom,en,"L'imagination est plus importante que le savoir.",,,draft,
"Il faut cultiver notre jardin.",voltaire,wisdom,fr,,Candide,"Chapitre 30",draft,2024-12-03
"Courage, mon ami : la vie est un voyage.",Leo Tolstoy,Courage,fr,,,,published,
`;

const AUTHORS = `slug,name_en,name_fr,years_en,years_fr,description_en,description_fr,category
,Example Person,Personne exemple,1900 to 1980,de 1900 à 1980,Replace this sample with a verified biography.,Remplacez cet exemple par une biographie vérifiée.,literature
`;

const THEMES = `slug,name_en,name_fr,description_en,description_fr,category
,Example Theme,Thème exemple,A short sentence about the theme.,Une courte phrase sur le thème.,general
`;

const FILES: Record<ImportKind, { name: string; content: string }> = {
  quotes: { name: "citations-exemple.csv", content: QUOTES },
  authors: { name: "auteurs-exemple.csv", content: AUTHORS },
  themes: { name: "themes-exemple.csv", content: THEMES },
};

export function exampleFile(kind: string): { name: string; content: string } | null {
  return kind === "quotes" || kind === "authors" || kind === "themes" ? { name: FILES[kind].name, content: BOM + FILES[kind].content } : null;
}
