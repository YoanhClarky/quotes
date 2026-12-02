import type { Messages } from "./en.ts";

// Neutral Portuguese: written to read naturally in Brazil and in Portugal.
export const pt: Messages = {
  meta: {
    title: "Quotes: descubra citações de todo o mundo",
    description:
      "Descubra citações de todo o mundo e, em breve, transforme-as em belas imagens prontas para as redes sociais. A biblioteca está em preparação.",
  },
  skip: "Ir para o conteúdo",
  header: {
    homeLabel: "Quotes, início",
    navLabel: "Navegação principal",
    soon: "Em breve",
    nav: {
      quotes: "Citações",
      authors: "Autores",
      topics: "Temas",
      create: "Criar imagens",
    },
  },
  controls: {
    language: "Idioma",
    theme: "Tema",
    themeLight: "Claro",
    themeDark: "Escuro",
    themeSystem: "Sistema",
  },
  hero: {
    eyebrow: "Citações de todo o mundo",
    title: "Palavras que valem a pena guardar, tornadas belas.",
    lead: "Descubra citações de todas as culturas e idiomas e transforme as que mais gosta em imagens feitas para compartilhar.",
    status: "A biblioteca e o criador de imagens estão em construção. Esta página é uma primeira prévia.",
  },
  search: {
    label: "Pesquisar citações",
    placeholder: "Pesquise por citação, autor ou tema",
    button: "Pesquisar",
    note: "A pesquisa ainda não está conectada. Ela abrirá com as primeiras citações publicadas.",
  },
  demo: {
    title: "Duas citações para testar o layout",
    badge: "Conteúdo de demonstração",
    notice:
      "Estas duas citações servem apenas para verificar como uma citação é lida em cada idioma. Elas não são a biblioteca de citações.",
    originalIn: "Original, {language}",
    topicLine: "Assunto: {topic}",
    source: "Fonte",
    addedOn: "Adicionada em {date}",
  },
  preview: {
    title: "Uma primeira prévia do criador de imagens",
    lead: "Em breve, qualquer citação poderá virar imagem: escolha um estilo, uma tipografia e um formato e baixe.",
    badge: "Prévia, ainda não disponível",
    styles: { paper: "Papel", ink: "Tinta", clay: "Argila" },
    formats: { square: "Quadrado", portrait: "Retrato", story: "Story" },
    caption: "Ilustração estática. Os três estilos e formatos mostrados são exemplos do que está planejado.",
  },
  customize: {
    title: "O que você poderá personalizar",
    lead: "Tudo o que segue está planejado. Nada está disponível ainda.",
    styles: { title: "Estilos visuais", text: "Visuais prontos, do papel discreto às cores marcantes." },
    typography: {
      title: "Tipografia",
      text: "Com ou sem serifa, tamanho e alinhamento, com suporte adequado a todas as escritas do site.",
    },
    colours: { title: "Cores e fundos", text: "Escolha uma paleta que combine com seu perfil ou sua marca." },
    formats: { title: "Formatos", text: "Quadrado, retrato e story para as principais redes sociais." },
    languages: { title: "Idiomas", text: "Mostre uma citação no idioma original ou em uma tradução." },
    credit: { title: "Créditos", text: "Mantenha o autor e a fonte na imagem, ou oculte-os." },
  },
  themes: {
    mind: "Mente",
    ethics: "Ética",
  },
  footer: {
    tagline: "Citações de todo o mundo, em breve prontas para compartilhar como imagens.",
    exploreTitle: "Explorar",
    explore: {
      demo: "Citações de demonstração",
      preview: "Prévia do criador de imagens",
      customize: "Personalização",
    },
    legalTitle: "Informações legais",
    legal: {
      privacy: "Política de privacidade",
      terms: "Termos de uso",
      notice: "Aviso legal",
      contact: "Contato",
    },
    legalNote: "Estas páginas estão em preparação.",
    languagesTitle: "Idiomas",
    product: "Um produto Codigone",
    rights: "© {year} Quotes",
  },
  notFound: {
    title: "Página não encontrada",
    text: "Esta página não existe ou foi movida.",
    back: "Voltar ao início",
  },
};
