"use client";
import { useSyncExternalStore } from "react";
import { Icon } from "./icons";

const EVENT = "planpulse:theme";
const read = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
const subscribe = (cb: () => void) => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); };

export function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, read, () => "light");
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" className={className} onClick={() => {
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("theme", next); } catch { /* private browsing: the choice lasts until reload */ }
      window.dispatchEvent(new Event(EVENT));
    }}><Icon name={next === "dark" ? "moon" : "sun"} />{next === "dark" ? "Dark theme" : "Light theme"}</button>
  );
}
