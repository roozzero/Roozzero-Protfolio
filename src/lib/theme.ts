export type ThemePreference = "dark" | "light" | "system";

export const ADMIN_THEME_KEY = "roozzero_admin_theme";
export const ADMIN_DENSITY_KEY = "roozzero_admin_density";

export function resolveEffectiveTheme(preference: ThemePreference): "dark" | "light" {
  if (preference === "light") return "light";
  if (preference === "system") {
    if (typeof window !== "undefined" && window.matchMedia) {
      return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    return "dark";
  }
  return "dark";
}

export function getStoredAdminTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem(ADMIN_THEME_KEY);
    if (saved === "dark" || saved === "light" || saved === "system") {
      return saved;
    }
  } catch {
    // ignore storage access errors
  }
  return "dark";
}

export function applyAdminTheme(preference: ThemePreference): "dark" | "light" {
  const resolved = resolveEffectiveTheme(preference);
  try {
    localStorage.setItem(ADMIN_THEME_KEY, preference);
  } catch {
    // ignore storage access errors
  }

  if (typeof document !== "undefined") {
    const root = document.documentElement;
    const isLight = resolved === "light";
    root.classList.toggle("theme-light", isLight);
    root.classList.toggle("dark", !isLight);
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("admin_theme_changed", { detail: { preference, resolved } })
    );
  }

  return resolved;
}

export function resetDocumentThemeToDark(): void {
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.classList.remove("theme-light");
    root.classList.add("dark");
    root.dataset.theme = "dark";
    root.style.colorScheme = "dark";
  }
}
