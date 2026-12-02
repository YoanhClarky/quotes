import type { Author, Quote } from "./types.ts";

/**
 * The authors of the demo quotes. Their names and the plain facts about them (when they lived, who
 * they were) are written for this demo in the site's eight languages: have them read by native
 * speakers, like the rest of the interface. Dates are the usual scholarly ones, and "c." marks
 * the approximate ones.
 */
const SENECA: Author = {
  slug: "seneca",
  name: {
    en: "Seneca",
    fr: "Sénèque",
    es: "Séneca",
    pt: "Sêneca",
    de: "Seneca",
    it: "Seneca",
    ar: "سينيكا",
    zh: "塞涅卡",
  },
  years: {
    en: "c. 4 BC to AD 65",
    fr: "vers 4 av. J.-C. à 65 apr. J.-C.",
    es: "hacia 4 a. C. a 65 d. C.",
    pt: "c. 4 a.C. a 65 d.C.",
    de: "ca. 4 v. Chr. bis 65 n. Chr.",
    it: "circa 4 a.C. a 65 d.C.",
    ar: "نحو 4 ق.م إلى 65 م",
    zh: "约公元前4年至公元65年",
  },
  description: {
    en: "Roman Stoic philosopher, playwright and statesman.",
    fr: "Philosophe stoïcien, dramaturge et homme d’État romain.",
    es: "Filósofo estoico, dramaturgo y estadista romano.",
    pt: "Filósofo estoico, dramaturgo e estadista romano.",
    de: "Römischer Stoiker, Dramatiker und Staatsmann.",
    it: "Filosofo stoico, drammaturgo e uomo di Stato romano.",
    ar: "فيلسوف رواقي روماني وكاتب مسرحي ورجل دولة.",
    zh: "古罗马斯多葛派哲学家、剧作家和政治家。",
  },
};

const CONFUCIUS: Author = {
  slug: "confucius",
  name: {
    en: "Confucius",
    fr: "Confucius",
    es: "Confucio",
    pt: "Confúcio",
    de: "Konfuzius",
    it: "Confucio",
    ar: "كونفوشيوس",
    zh: "孔子",
  },
  years: {
    en: "551 to 479 BC",
    fr: "551 à 479 av. J.-C.",
    es: "551 a 479 a. C.",
    pt: "551 a 479 a.C.",
    de: "551 bis 479 v. Chr.",
    it: "551 a 479 a.C.",
    ar: "551 إلى 479 ق.م",
    zh: "公元前551年至前479年",
  },
  description: {
    en: "Chinese philosopher and teacher. His sayings are gathered in the Analects.",
    fr: "Philosophe et maître chinois. Ses propos sont réunis dans les Entretiens.",
    es: "Filósofo y maestro chino. Sus dichos están reunidos en las Analectas.",
    pt: "Filósofo e mestre chinês. Seus ditos estão reunidos nos Analectos.",
    de: "Chinesischer Philosoph und Lehrer. Seine Aussprüche sind in den Gesprächen gesammelt.",
    it: "Filosofo e maestro cinese. I suoi detti sono raccolti nei Dialoghi.",
    ar: "فيلسوف ومعلم صيني. جُمعت أقواله في «حوارات كونفوشيوس».",
    zh: "中国哲学家、教育家。他的言论被汇集在《论语》中。",
  },
};

/** Every author the site knows, whether or not they have a published quote. */
export const DEMO_AUTHORS: readonly Author[] = [SENECA, CONFUCIUS];

/**
 * The two demo quotes. They exist to check how a quote reads in each language, nothing more: the
 * home page says so, and `isDemo` keeps them out of structured data.
 *
 * Both are ancient and well attributed. The original wording is quoted from the work named in
 * `source`. The translations below were written for this demo, not taken from a published
 * edition, so they must not be reused as reference translations once the library exists.
 */
export const DEMO_QUOTES: readonly Quote[] = [
  {
    id: "q_4h8w2nzk6e",
    // Seneca, Letters to Lucilius, 13.4 (Latin).
    text: "Plura sunt, Lucili, quae nos terrent quam quae premunt; et saepius opinione quam re laboramus.",
    originalLanguage: "la",
    author: SENECA,
    theme: "mind",
    translations: {
      en: "There are more things that frighten us than that crush us, Lucilius; we suffer more often in imagination than in reality.",
      fr: "Il y a plus de choses, Lucilius, qui nous effraient que de choses qui nous accablent ; nous souffrons plus souvent par l’imagination que dans la réalité.",
      es: "Son más las cosas, Lucilio, que nos asustan que las que nos oprimen; sufrimos más a menudo por la imaginación que por la realidad.",
      pt: "São mais as coisas, Lucílio, que nos assustam do que as que nos oprimem; sofremos mais vezes na imaginação do que na realidade.",
      de: "Es gibt mehr, Lucilius, was uns erschreckt, als was uns bedrückt; öfter leiden wir in der Einbildung als in der Wirklichkeit.",
      it: "Sono più le cose, Lucilio, che ci spaventano di quelle che ci opprimono; soffriamo più spesso per l’immaginazione che per la realtà.",
      ar: "ما يخيفنا، يا لوكيليوس، أكثر مما يثقل علينا؛ ونحن نعاني في الخيال أكثر مما نعاني في الواقع.",
      zh: "卢基里乌斯，令我们害怕的事比压垮我们的事更多；我们受苦，多半是在想象里，而不是在现实中。",
    },
    source: {
      title: {
        en: "Letters to Lucilius",
        fr: "Lettres à Lucilius",
        es: "Cartas a Lucilio",
        pt: "Cartas a Lucílio",
        de: "Briefe an Lucilius",
        it: "Lettere a Lucilio",
        ar: "رسائل إلى لوكيليوس",
        zh: "《道德书简》",
      },
      reference: "13.4",
    },
    addedAt: "2026-12-02",
    status: "published",
    isDemo: true,
  },
  {
    id: "q_9c3tqv5x1m",
    // Confucius, Analects, 15.24 (Literary Chinese, traditional characters).
    text: "己所不欲，勿施於人。",
    originalLanguage: "lzh",
    author: CONFUCIUS,
    theme: "ethics",
    translations: {
      en: "Do not do to others what you would not want done to yourself.",
      fr: "Ne fais pas aux autres ce que tu ne voudrais pas qu’on te fasse.",
      es: "No hagas a los demás lo que no quieras que te hagan a ti.",
      pt: "Não faça aos outros aquilo que você não quer para si.",
      de: "Was du selbst nicht willst, das tu auch anderen nicht an.",
      it: "Non fare agli altri ciò che non vuoi sia fatto a te.",
      ar: "لا تفعل بالآخرين ما لا تحب أن يُفعل بك.",
      zh: "自己不想要的，不要强加给别人。",
    },
    source: {
      title: {
        en: "The Analects",
        fr: "Les Entretiens",
        es: "Analectas",
        pt: "Analectos",
        de: "Gespräche",
        it: "Dialoghi",
        ar: "حوارات كونفوشيوس",
        zh: "《论语》",
      },
      reference: "15.24",
    },
    addedAt: "2026-12-02",
    status: "published",
    isDemo: true,
  },
];
