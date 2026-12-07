import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
export type Theme = "light" | "dark" | "system";
const key = "easynote-theme";
export function useTheme(enabled = true) {
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">(() =>
    document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  );
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem(key);
    return saved === "dark" || saved === "light" ? saved : "system";
  });
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === key)
        setTheme(
          event.newValue === "dark" || event.newValue === "light"
            ? event.newValue
            : "system",
        );
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      document.documentElement.dataset.theme = resolved;
      setResolvedTheme(resolved);
      document.documentElement.style.colorScheme = resolved;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", resolved === "dark" ? "#151e23" : "#17695b");
    };
    localStorage.setItem(key, theme);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme, enabled]);
  return [theme, setTheme, resolvedTheme] as const;
}
export function ThemeSelector({
  theme,
  onChange,
}: {
  theme: Theme;
  onChange: (theme: Theme) => void;
}) {
  return (
    <div className="theme-selector" role="group" aria-label="Chế độ giao diện">
      {(
        [
          { value: "light", title: "Sáng", icon: Sun },
          { value: "dark", title: "Tối", icon: Moon },
          { value: "system", title: "Theo hệ thống", icon: Monitor },
        ] as const
      ).map((item) => (
        <button
          key={item.value}
          type="button"
          className={theme === item.value ? "selected" : ""}
          aria-pressed={theme === item.value}
          onClick={() => onChange(item.value)}
        >
          <item.icon size={17} />
          <span>{item.title}</span>
        </button>
      ))}
    </div>
  );
}
