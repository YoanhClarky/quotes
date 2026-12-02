import type { Messages } from "./en.ts";

// Simplified Chinese, with full-width punctuation.
export const zh: Messages = {
  meta: {
    title: "Quotes：探索世界各地的名言",
    description: "探索世界各地的名言，并很快可将它们制作成适合社交网络分享的精美图片。名言库正在筹备中。",
  },
  skip: "跳到主要内容",
  header: {
    homeLabel: "Quotes，首页",
    navLabel: "主导航",
    soon: "即将推出",
    nav: {
      quotes: "名言",
      authors: "作者",
      topics: "主题",
      create: "制作图片",
    },
  },
  controls: {
    language: "语言",
    theme: "外观",
    themeLight: "浅色",
    themeDark: "深色",
    themeSystem: "跟随系统",
  },
  hero: {
    eyebrow: "来自世界各地的名言",
    title: "值得珍藏的话语，美好呈现。",
    lead: "发现来自各种文化与语言的名言，再把你喜欢的做成适合分享的图片。",
    status: "名言库和图片制作工具正在建设中，本页是第一眼预览。",
  },
  search: {
    label: "搜索名言",
    placeholder: "按名言、作者或主题搜索",
    button: "搜索",
    note: "搜索功能尚未接通，将随首批正式发布的名言一起开放。",
  },
  demo: {
    title: "两条用来试排版的名言",
    badge: "演示内容",
    notice: "这两条名言仅用于检验名言在各语言下的阅读效果，并不是名言库。",
    originalIn: "原文（{language}）",
    topicLine: "主题：{topic}",
    source: "出处",
    addedOn: "添加于 {date}",
  },
  preview: {
    title: "图片制作工具的第一眼预览",
    lead: "很快，任何一条名言都能变成图片：选择风格、字体和尺寸，然后下载。",
    badge: "预览，尚未开放",
    styles: { paper: "纸张", ink: "墨色", clay: "陶土" },
    formats: { square: "方形", portrait: "竖版", story: "快拍" },
    caption: "静态示意图。图中的三种风格和尺寸只是计划内容的示例。",
  },
  customize: {
    title: "你将可以自定义的内容",
    lead: "以下全部为计划中的功能，目前都尚未开放。",
    styles: { title: "视觉风格", text: "现成的样式，从素净的纸张到鲜明的色彩。" },
    typography: {
      title: "字体排版",
      text: "衬线或无衬线，字号与对齐，并完整支持本站所有文字。",
    },
    colours: { title: "颜色与背景", text: "选择与你的账号或品牌相配的配色。" },
    formats: { title: "尺寸", text: "适用于主流社交网络的方形、竖版和快拍尺寸。" },
    languages: { title: "语言", text: "以原文或译文展示一条名言。" },
    credit: { title: "署名", text: "在图片上保留作者和出处，或将其隐藏。" },
  },
  themes: {
    mind: "心智",
    ethics: "伦理",
  },
  footer: {
    tagline: "来自世界各地的名言，很快可做成图片分享。",
    exploreTitle: "探索",
    explore: {
      demo: "演示名言",
      preview: "图片制作工具预览",
      customize: "自定义",
    },
    legalTitle: "法律信息",
    legal: {
      privacy: "隐私政策",
      terms: "使用条款",
      notice: "法律声明",
      contact: "联系我们",
    },
    legalNote: "这些页面正在准备中。",
    languagesTitle: "语言",
    product: "Codigone 旗下产品",
    rights: "© {year} Quotes",
  },
  notFound: {
    title: "页面未找到",
    text: "此页面不存在或已被移动。",
    back: "返回首页",
  },
};
