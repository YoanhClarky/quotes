import type { Quote } from "./types.ts";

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
    author: {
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
    },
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
    author: {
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
    },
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
