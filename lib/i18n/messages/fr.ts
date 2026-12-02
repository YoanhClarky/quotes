import type { Messages } from "./en.ts";

// French typography: a no-break space ( ) before ":" ";" "?" "!" and inside « ».
export const fr: Messages = {
  meta: {
    title: "Quotes : découvrez des citations du monde entier",
    description:
      "Découvrez des citations du monde entier et, bientôt, transformez-les en belles images prêtes pour les réseaux sociaux. La bibliothèque est en préparation.",
  },
  skip: "Aller au contenu",
  header: {
    homeLabel: "Quotes, accueil",
    navLabel: "Navigation principale",
    soon: "Bientôt",
    nav: {
      quotes: "Citations",
      authors: "Auteurs",
      topics: "Thèmes",
      create: "Créer des visuels",
    },
  },
  controls: {
    language: "Langue",
    theme: "Thème",
    themeLight: "Clair",
    themeDark: "Sombre",
    themeSystem: "Système",
  },
  hero: {
    eyebrow: "Des citations du monde entier",
    title: "Des mots à garder, mis en beauté.",
    lead: "Découvrez des citations de toutes les cultures et de toutes les langues, puis transformez celles que vous aimez en images pensées pour être partagées.",
    status: "La bibliothèque et le créateur de visuels sont en cours de construction. Cette page en offre un premier aperçu.",
  },
  search: {
    label: "Rechercher des citations",
    placeholder: "Rechercher une citation, un auteur ou un thème",
    button: "Rechercher",
    note: "La recherche n’est pas encore connectée. Elle ouvrira avec les premières citations publiées.",
  },
  demo: {
    title: "Deux citations pour essayer la mise en page",
    badge: "Contenu de démonstration",
    notice:
      "Ces deux citations servent uniquement à vérifier la lecture d’une citation dans chaque langue. Ce n’est pas la bibliothèque de citations.",
    originalIn: "Original, {language}",
    topicLine: "Sujet : {topic}",
    source: "Source",
    addedOn: "Ajoutée le {date}",
  },
  preview: {
    title: "Un premier aperçu du créateur de visuels",
    lead: "Bientôt, chaque citation pourra devenir une image : choisissez un style, une typographie et un format, puis téléchargez-la.",
    badge: "Aperçu, pas encore disponible",
    styles: { paper: "Papier", ink: "Encre", clay: "Argile" },
    formats: { square: "Carré", portrait: "Portrait", story: "Story" },
    caption: "Illustration statique. Les trois styles et formats présentés sont des exemples de ce qui est prévu.",
  },
  customize: {
    title: "Ce que vous pourrez personnaliser",
    lead: "Tout ce qui suit est prévu. Rien n’est encore disponible.",
    styles: { title: "Styles visuels", text: "Des rendus prêts à l’emploi, du papier sobre aux couleurs franches." },
    typography: {
      title: "Typographie",
      text: "Empattement ou bâton, taille et alignement, avec un vrai support de tous les systèmes d’écriture du site.",
    },
    colours: { title: "Couleurs et fonds", text: "Choisissez une palette adaptée à votre fil ou à votre marque." },
    formats: { title: "Formats", text: "Carré, portrait et story pour les principaux réseaux sociaux." },
    languages: { title: "Langues", text: "Affichez une citation dans sa langue d’origine ou dans une traduction." },
    credit: { title: "Mention", text: "Gardez l’auteur et la source sur l’image, ou masquez-les." },
  },
  themes: {
    mind: "Esprit",
    ethics: "Éthique",
  },
  footer: {
    tagline: "Des citations du monde entier, bientôt prêtes à être partagées en images.",
    exploreTitle: "Explorer",
    explore: {
      demo: "Citations de démonstration",
      preview: "Aperçu du créateur de visuels",
      customize: "Personnalisation",
    },
    legalTitle: "Informations légales",
    legal: {
      privacy: "Politique de confidentialité",
      terms: "Conditions d’utilisation",
      notice: "Mentions légales",
      contact: "Contact",
    },
    legalNote: "Ces pages sont en préparation.",
    languagesTitle: "Langues",
    product: "Un produit Codigone",
    rights: "© {year} Quotes",
  },
  notFound: {
    title: "Page introuvable",
    text: "Cette page n’existe pas ou a été déplacée.",
    back: "Retour à l’accueil",
  },
};
