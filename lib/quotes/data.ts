import type { Author, AuthorCategory, Quote } from "./types.ts";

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
  category: "philosophy",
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
  category: "philosophy",
};

function catalogueAuthor(slug: string, name: string, years: string, description: string, category: AuthorCategory): Author {
  return {
    slug,
    name: { en: name },
    years: { en: years },
    description: { en: description },
    category,
  };
}

const CATALOGUE_AUTHORS: readonly Author[] = [
  catalogueAuthor("plato", "Plato", "428/427 to 348/347 BC", "Greek philosopher and founder of the Academy.", "philosophy"),
  catalogueAuthor("aristotle", "Aristotle", "384 to 322 BC", "Greek philosopher whose works shaped logic, science and ethics.", "philosophy"),
  catalogueAuthor("socrates", "Socrates", "470 to 399 BC", "Greek philosopher known for the Socratic method.", "philosophy"),
  catalogueAuthor("marcus-aurelius", "Marcus Aurelius", "AD 121 to 180", "Roman emperor and Stoic philosopher.", "philosophy"),
  catalogueAuthor("epictetus", "Epictetus", "c. AD 50 to 135", "Greek Stoic philosopher and former slave.", "philosophy"),
  catalogueAuthor("lao-tzu", "Lao Tzu", "Traditional dates unknown", "Chinese philosopher traditionally associated with Taoism.", "philosophy"),
  catalogueAuthor("zhuangzi", "Zhuangzi", "c. 369 to 286 BC", "Chinese philosopher and author of the Zhuangzi.", "philosophy"),
  catalogueAuthor("augustine-of-hippo", "Augustine of Hippo", "AD 354 to 430", "Roman African theologian and philosopher.", "philosophy"),
  catalogueAuthor("friedrich-nietzsche", "Friedrich Nietzsche", "1844 to 1900", "German philosopher and philologist.", "philosophy"),

  catalogueAuthor("isaac-newton", "Isaac Newton", "1643 to 1727", "English physicist and mathematician.", "science"),
  catalogueAuthor("galileo-galilei", "Galileo Galilei", "1564 to 1642", "Italian astronomer and physicist.", "science"),
  catalogueAuthor("charles-darwin", "Charles Darwin", "1809 to 1882", "English naturalist who developed the theory of evolution by natural selection.", "science"),
  catalogueAuthor("albert-einstein", "Albert Einstein", "1879 to 1955", "German-born theoretical physicist.", "science"),
  catalogueAuthor("marie-curie", "Marie Curie", "1867 to 1934", "Polish-French physicist and chemist.", "science"),
  catalogueAuthor("richard-feynman", "Richard Feynman", "1918 to 1988", "American theoretical physicist and educator.", "science"),
  catalogueAuthor("stephen-hawking", "Stephen Hawking", "1942 to 2018", "British theoretical physicist and cosmologist.", "science"),
  catalogueAuthor("ada-lovelace", "Ada Lovelace", "1815 to 1852", "English mathematician and early computing pioneer.", "science"),
  catalogueAuthor("alan-turing", "Alan Turing", "1912 to 1954", "British mathematician and computer scientist.", "science"),
  catalogueAuthor("nikola-tesla", "Nikola Tesla", "1856 to 1943", "Serbian-American inventor and electrical engineer.", "science"),

  catalogueAuthor("sherlock-holmes", "Sherlock Holmes", "Fictional character", "Fictional detective created by Arthur Conan Doyle.", "fiction"),
  catalogueAuthor("hamlet", "Hamlet", "Fictional character", "Prince of Denmark and protagonist of Shakespeare's tragedy.", "fiction"),
  catalogueAuthor("don-quixote", "Don Quixote", "Fictional character", "Idealistic knight and protagonist of Cervantes's novel.", "fiction"),
  catalogueAuthor("d-artagnan", "d'Artagnan", "Fictional character", "Musketeer and central character in Dumas's novels.", "fiction"),
  catalogueAuthor("edmond-dantes", "Edmond Dantès", "Fictional character", "Protagonist of The Count of Monte Cristo.", "fiction"),
  catalogueAuthor("jean-valjean", "Jean Valjean", "Fictional character", "Protagonist of Victor Hugo's Les Misérables.", "fiction"),
  catalogueAuthor("jay-gatsby", "Jay Gatsby", "Fictional character", "Enigmatic protagonist of The Great Gatsby.", "fiction"),
  catalogueAuthor("atticus-finch", "Atticus Finch", "Fictional character", "Lawyer and moral figure in To Kill a Mockingbird.", "fiction"),
  catalogueAuthor("candide", "Candide", "Fictional character", "Optimistic traveller in Voltaire's satire.", "fiction"),
  catalogueAuthor("tarzan", "Tarzan", "Fictional character", "Raised-in-the-wild hero created by Edgar Rice Burroughs.", "fiction"),

  catalogueAuthor("walt-disney", "Walt Disney", "1901 to 1966", "American animator, filmmaker and entrepreneur.", "entertainment"),
  catalogueAuthor("charlie-chaplin", "Charlie Chaplin", "1889 to 1977", "English actor and pioneering filmmaker.", "entertainment"),
  catalogueAuthor("audrey-hepburn", "Audrey Hepburn", "1929 to 1993", "Belgian-British actress and humanitarian.", "entertainment"),
  catalogueAuthor("marilyn-monroe", "Marilyn Monroe", "1926 to 1962", "American actress and cultural icon.", "entertainment"),
  catalogueAuthor("marlon-brando", "Marlon Brando", "1924 to 2004", "American actor known for influential screen performances.", "entertainment"),
  catalogueAuthor("robert-de-niro", "Robert De Niro", "1943", "American actor and filmmaker.", "entertainment"),
  catalogueAuthor("steven-spielberg", "Steven Spielberg", "1946", "American filmmaker and producer.", "entertainment"),
  catalogueAuthor("hayao-miyazaki", "Hayao Miyazaki", "1941", "Japanese animator and filmmaker.", "entertainment"),
  catalogueAuthor("alfred-hitchcock", "Alfred Hitchcock", "1899 to 1980", "English filmmaker known for suspense cinema.", "entertainment"),
  catalogueAuthor("meryl-streep", "Meryl Streep", "1949", "American actor with a wide range of screen roles.", "entertainment"),

  catalogueAuthor("leonardo-da-vinci", "Leonardo da Vinci", "1452 to 1519", "Italian Renaissance painter, engineer and inventor.", "art"),
  catalogueAuthor("michelangelo", "Michelangelo", "1475 to 1564", "Italian Renaissance sculptor and painter.", "art"),
  catalogueAuthor("rembrandt", "Rembrandt", "1606 to 1669", "Dutch Golden Age painter and printmaker.", "art"),
  catalogueAuthor("vincent-van-gogh", "Vincent van Gogh", "1853 to 1890", "Dutch post-Impressionist painter.", "art"),
  catalogueAuthor("claude-monet", "Claude Monet", "1840 to 1926", "French founder of Impressionist painting.", "art"),
  catalogueAuthor("pablo-picasso", "Pablo Picasso", "1881 to 1973", "Spanish painter and co-founder of Cubism.", "art"),
  catalogueAuthor("frida-kahlo", "Frida Kahlo", "1907 to 1954", "Mexican painter known for deeply personal self-portraits.", "art"),
  catalogueAuthor("salvador-dali", "Salvador Dalí", "1904 to 1989", "Spanish Surrealist artist.", "art"),
  catalogueAuthor("hokusai", "Hokusai", "1760 to 1849", "Japanese ukiyo-e artist.", "art"),
  catalogueAuthor("auguste-rodin", "Auguste Rodin", "1840 to 1917", "French sculptor associated with modern sculpture.", "art"),

  catalogueAuthor("mozart", "Wolfgang Amadeus Mozart", "1756 to 1791", "Austrian composer of the Classical period.", "music"),
  catalogueAuthor("ludwig-van-beethoven", "Ludwig van Beethoven", "1770 to 1827", "German composer and pianist.", "music"),
  catalogueAuthor("frederic-chopin", "Frédéric Chopin", "1810 to 1849", "Polish composer and pianist.", "music"),
  catalogueAuthor("johan-sebastian-bach", "Johann Sebastian Bach", "1685 to 1750", "German composer of the Baroque period.", "music"),
  catalogueAuthor("ella-fitzgerald", "Ella Fitzgerald", "1917 to 1996", "American jazz singer.", "music"),
  catalogueAuthor("louis-armstrong", "Louis Armstrong", "1901 to 1971", "American jazz trumpeter and singer.", "music"),
  catalogueAuthor("bob-dylan", "Bob Dylan", "1941", "American singer-songwriter.", "music"),
  catalogueAuthor("aretha-franklin", "Aretha Franklin", "1942 to 2018", "American soul singer and pianist.", "music"),
  catalogueAuthor("beyonce", "Beyoncé", "1981", "American singer, songwriter and performer.", "music"),
  catalogueAuthor("leonard-cohen", "Leonard Cohen", "1934 to 2016", "Canadian singer-songwriter and poet.", "music"),

  catalogueAuthor("winston-churchill", "Winston Churchill", "1874 to 1965", "British statesman and wartime prime minister.", "leadership"),
  catalogueAuthor("pericles", "Pericles", "c. 495 to 429 BC", "Athenian statesman and general.", "leadership"),
  catalogueAuthor("augustus", "Augustus", "63 BC to AD 14", "First Roman emperor.", "leadership"),
  catalogueAuthor("elizabeth-i", "Elizabeth I", "1533 to 1603", "Queen of England and Ireland.", "leadership"),
  catalogueAuthor("catherine-the-great", "Catherine the Great", "1729 to 1796", "Empress of Russia.", "leadership"),
  catalogueAuthor("eleanor-roosevelt", "Eleanor Roosevelt", "1884 to 1962", "American diplomat and human-rights advocate.", "leadership"),
  catalogueAuthor("golda-meir", "Golda Meir", "1898 to 1978", "Israeli stateswoman and prime minister.", "leadership"),
  catalogueAuthor("indira-gandhi", "Indira Gandhi", "1917 to 1984", "Indian prime minister.", "leadership"),
  catalogueAuthor("angela-merkel", "Angela Merkel", "1954", "German physicist and former chancellor.", "leadership"),
  catalogueAuthor("nelson-mandela", "Nelson Mandela", "1918 to 2013", "South African leader and anti-apartheid campaigner.", "leadership"),

  catalogueAuthor("cleopatra", "Cleopatra VII", "69 to 30 BC", "Last active ruler of the Ptolemaic Kingdom of Egypt.", "history"),
  catalogueAuthor("alexander-the-great", "Alexander the Great", "356 to 323 BC", "Macedonian king and military commander.", "history"),
  catalogueAuthor("julius-caesar", "Julius Caesar", "100 to 44 BC", "Roman general and statesman.", "history"),
  catalogueAuthor("joan-of-arc", "Joan of Arc", "c. 1412 to 1431", "French heroine and military leader.", "history"),
  catalogueAuthor("abraham-lincoln", "Abraham Lincoln", "1809 to 1865", "16th president of the United States.", "history"),
  catalogueAuthor("mahatma-gandhi", "Mahatma Gandhi", "1869 to 1948", "Indian leader of nonviolent resistance.", "history"),
  catalogueAuthor("martin-luther-king", "Martin Luther King Jr.", "1929 to 1968", "American civil-rights leader and pastor.", "history"),
  catalogueAuthor("rosa-parks", "Rosa Parks", "1913 to 2005", "American civil-rights activist.", "history"),
  catalogueAuthor("malala-yousafzai", "Malala Yousafzai", "1997", "Pakistani activist for girls' education.", "history"),
  catalogueAuthor("anne-frank", "Anne Frank", "1929 to 1945", "Jewish diarist during the Second World War.", "history"),

  catalogueAuthor("shakespeare", "William Shakespeare", "1564 to 1616", "English playwright and poet.", "literature"),
  catalogueAuthor("homer", "Homer", "Dates unknown", "Ancient Greek poet traditionally associated with the Iliad and Odyssey.", "literature"),
  catalogueAuthor("dante-alighieri", "Dante Alighieri", "c. 1265 to 1321", "Italian poet and author of the Divine Comedy.", "literature"),
  catalogueAuthor("miguel-de-cervantes", "Miguel de Cervantes", "1547 to 1616", "Spanish novelist and author of Don Quixote.", "literature"),
  catalogueAuthor("johann-wolfgang-von-goethe", "Johann Wolfgang von Goethe", "1749 to 1832", "German poet, playwright and statesman.", "literature"),
  catalogueAuthor("leo-tolstoy", "Leo Tolstoy", "1828 to 1910", "Russian novelist and thinker.", "literature"),
  catalogueAuthor("fyodor-dostoevsky", "Fyodor Dostoevsky", "1821 to 1881", "Russian novelist and philosopher.", "literature"),
  catalogueAuthor("victor-hugo", "Victor Hugo", "1802 to 1885", "French novelist, poet and dramatist.", "literature"),
  catalogueAuthor("franz-kafka", "Franz Kafka", "1883 to 1924", "Czech writer in German.", "literature"),
  catalogueAuthor("virginia-woolf", "Virginia Woolf", "1882 to 1941", "English modernist novelist and essayist.", "literature"),

  catalogueAuthor("muhammad-ali", "Muhammad Ali", "1942 to 2016", "American heavyweight boxer and activist.", "sports"),
  catalogueAuthor("jesse-owens", "Jesse Owens", "1913 to 1980", "American track-and-field athlete.", "sports"),
  catalogueAuthor("pele", "Pelé", "1940 to 2022", "Brazilian footballer.", "sports"),
  catalogueAuthor("serena-williams", "Serena Williams", "1981", "American professional tennis player.", "sports"),
  catalogueAuthor("michael-jordan", "Michael Jordan", "1963", "American basketball player.", "sports"),
  catalogueAuthor("usain-bolt", "Usain Bolt", "1986", "Jamaican sprinter.", "sports"),
  catalogueAuthor("roger-federer", "Roger Federer", "1981", "Swiss professional tennis player.", "sports"),
  catalogueAuthor("nadia-comaneci", "Nadia Comăneci", "1961", "Romanian gymnast and Olympic champion.", "sports"),
  catalogueAuthor("wayne-gretzky", "Wayne Gretzky", "1961", "Canadian ice hockey player.", "sports"),
  catalogueAuthor("lionel-messi", "Lionel Messi", "1987", "Argentine footballer.", "sports"),
];

/** Every author the site knows, whether or not they have a published quote. */
export const DEMO_AUTHORS: readonly Author[] = [SENECA, CONFUCIUS, ...CATALOGUE_AUTHORS];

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
