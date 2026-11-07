"use client";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
const suscribir = () => () => {};
export default function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // Montado en cliente: true solo después de hidratar, sin setState en efecto.
  const ok = useSyncExternalStore(suscribir, () => true, () => false);
  if (!ok) return <span className="size-9" />;
  const dark = resolvedTheme === "dark";
  return (
    <button aria-label="Cambiar tema" onClick={() => setTheme(dark ? "light" : "dark")}
      className="grid size-9 place-items-center rounded-lg border border-line hover:bg-hover">
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
