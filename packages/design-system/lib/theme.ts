export const THEME_STORAGE_KEY = "am-theme";

// Runs in the head before anything is drawn, so the wrong mode never flashes.
// Follows the device, also when it changes later, until the person picks a mode.
export const THEME_INIT_SCRIPT = `(()=>{const m=matchMedia("(prefers-color-scheme: dark)");const a=()=>{let t=null;try{t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch{}document.documentElement.classList.toggle("dark",t?t==="dark":m.matches)};a();m.addEventListener("change",a)})()`;

/** Switches the page's mode and remembers the choice. */
export const setTheme = (theme: "light" | "dark") => {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be blocked. The choice then lasts until the page reloads.
  }
};
