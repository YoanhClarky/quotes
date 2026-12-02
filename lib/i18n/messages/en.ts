import type { QuoteTheme } from "../../quotes/types.ts";

/**
 * The reference dictionary. Every other language has exactly these keys, and its type is
 * `Messages`, so a missing or extra key is a compile error. Placeholders such as `{date}` must
 * appear in every language (checked by lib/i18n/messages.test.ts).
 *
 * No interface text lives in a component: it all comes from here.
 */
export const en = {
  meta: {
    title: "Quotes: discover quotes from around the world",
    description:
      "Discover quotes from around the world and, soon, turn them into beautiful images ready for social networks. The library is being prepared.",
  },
  skip: "Skip to content",
  header: {
    homeLabel: "Quotes, home",
    navLabel: "Main navigation",
    soon: "Soon",
    nav: {
      quotes: "Quotes",
      authors: "Authors",
      topics: "Topics",
      create: "Create visuals",
    },
  },
  controls: {
    language: "Language",
    theme: "Theme",
    themeLight: "Light",
    themeDark: "Dark",
    themeSystem: "System",
  },
  hero: {
    eyebrow: "Quotes from around the world",
    title: "Words worth keeping, made beautiful.",
    lead: "Discover quotes from every culture and language, then turn the ones you love into images made for sharing.",
    cta: "See the preview",
    status: "The library and the visual creator are being built. This page is a first look.",
  },
  search: {
    label: "Search quotes",
    placeholder: "Search by quote, author or topic",
    note: "Search is not connected yet. It opens with the first published quotes.",
  },
  demo: {
    title: "Two quotes to try the layout",
    badge: "Demo content",
    notice: "These two quotes only check how a quote reads in each language. They are not the quote library.",
    originalIn: "Original, {language}",
    topicLine: "Topic: {topic}",
    source: "Source",
    addedOn: "Added on {date}",
  },
  preview: {
    title: "A first look at the visual creator",
    lead: "Soon, any quote will become an image: pick a style, a typeface and a format, then download it.",
    badge: "Preview, not available yet",
    styles: { paper: "Paper", ink: "Ink", clay: "Clay" },
    formats: { square: "Square", portrait: "Portrait", story: "Story" },
    caption: "Static illustration. The three styles and formats shown are examples of what is planned.",
  },
  customize: {
    title: "What you will be able to customize",
    lead: "Everything below is planned. None of it is available yet.",
    styles: { title: "Visual styles", text: "Ready-made looks, from quiet paper to bold colour." },
    typography: {
      title: "Typography",
      text: "Serif or sans, size and alignment, with proper support for every script of the site.",
    },
    colours: { title: "Colours and backgrounds", text: "Pick a palette that fits your feed or your brand." },
    formats: { title: "Formats", text: "Square, portrait and story sizes for the main social networks." },
    languages: { title: "Languages", text: "Show a quote in its original language or in a translation." },
    credit: { title: "Credit", text: "Keep the author and the source on the image, or hide them." },
  },
  themes: {
    mind: "Mind",
    ethics: "Ethics",
  } satisfies Record<QuoteTheme, string>,
  footer: {
    tagline: "Quotes from around the world, soon ready to share as images.",
    exploreTitle: "Explore",
    explore: {
      demo: "Demo quotes",
      preview: "Visual creator preview",
      customize: "Customization",
    },
    legalTitle: "Legal",
    legal: {
      privacy: "Privacy policy",
      terms: "Terms of use",
      notice: "Legal notice",
      contact: "Contact",
    },
    legalNote: "These pages are being prepared.",
    languagesTitle: "Languages",
    product: "A Codigone product",
    rights: "© {year} Quotes",
  },
  notFound: {
    title: "Page not found",
    text: "This page does not exist or has moved.",
    back: "Back to the home page",
  },
};

export type Messages = typeof en;
