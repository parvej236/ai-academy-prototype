/* Shared by the theme toggle (client) and the root layout (server). */
export const THEME_KEY = "aia-theme";

/* runs in <head> before the first paint, so a saved dark theme never flashes light */
export const themeScript = `try{if(localStorage.getItem("${THEME_KEY}")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;
