// Puts the offline page in the visitor's language: the one they chose on the site (the same cookie as the site's),
// else the one of the browser, else English. Without this script the page is in English and still works.
(function () {
  var TEXT = {
    en: { title: "You are offline", text: "Quotes needs a connection to open this page. Check your connection and try again.", retry: "Try again" },
    fr: { title: "Vous êtes hors ligne", text: "Quotes a besoin d’une connexion pour ouvrir cette page. Vérifiez votre connexion et réessayez.", retry: "Réessayer" },
    es: { title: "Sin conexión", text: "Quotes necesita conexión para abrir esta página. Comprueba tu conexión e inténtalo de nuevo.", retry: "Reintentar" },
    pt: { title: "Você está offline", text: "O Quotes precisa de conexão para abrir esta página. Verifique sua conexão e tente novamente.", retry: "Tentar novamente" },
    de: { title: "Sie sind offline", text: "Quotes braucht eine Verbindung, um diese Seite zu öffnen. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.", retry: "Erneut versuchen" },
    it: { title: "Sei offline", text: "Quotes ha bisogno di una connessione per aprire questa pagina. Controlla la connessione e riprova.", retry: "Riprova" },
    ar: { title: "أنت غير متصل بالإنترنت", text: "يحتاج Quotes إلى اتصال لفتح هذه الصفحة. تحقق من اتصالك وحاول مرة أخرى.", retry: "إعادة المحاولة" },
    zh: { title: "你已离线", text: "打开此页面需要网络连接。请检查网络后重试。", retry: "重试" },
  };

  function chosenLanguage() {
    var match = /(?:^|; )quotes_locale=([a-z]{2})/.exec(document.cookie);
    return match ? match[1] : null;
  }

  function pick() {
    var wanted = [chosenLanguage()].concat(navigator.languages && navigator.languages.length ? Array.prototype.slice.call(navigator.languages) : [navigator.language]);
    for (var index = 0; index < wanted.length; index++) {
      var code = String(wanted[index] || "").toLowerCase().slice(0, 2);
      if (Object.prototype.hasOwnProperty.call(TEXT, code)) return code;
    }
    return "en";
  }

  var language = pick();
  var words = TEXT[language];
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  document.getElementById("title").textContent = words.title;
  document.getElementById("text").textContent = words.text;
  var retry = document.getElementById("retry");
  retry.textContent = words.retry;
  // The address shown is the page that was asked for: asking again is the way back.
  retry.addEventListener("click", function () {
    window.location.reload();
  });
})();
