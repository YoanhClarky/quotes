export const THEME_STORAGE_KEY = "quotes-theme";

export type ThemeChoice = "system" | "light" | "dark";

/**
 * Runs in `<head>`, before the first paint, so a visitor who chose a theme never sees a flash of
 * the other one. With no stored choice it does nothing and the CSS follows the system setting.
 * The page's CSP nonce lets this one inline script run; it is the only inline script of our own.
 */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
