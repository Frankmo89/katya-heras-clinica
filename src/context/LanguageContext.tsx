"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";

export type Lang = "es" | "en";

interface LanguageContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Picks the ES string when lang === 'es', otherwise the EN string. */
  t: (es: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

// ── Remembered language (localStorage) ─────────────────────────────────────
// The visitor's choice survives reloads and page changes. useSyncExternalStore
// renders Spanish on the server and during hydration (getServerSnapshot),
// then switches to the saved choice on the client without a mismatch.
const STORAGE_KEY = "kh-lang";
const listeners = new Set<() => void>();
let memoryLang: Lang = "es"; // used when storage is blocked (private mode, embeds)

function readLang(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "es" || saved === "en") return saved;
  } catch {
    /* storage blocked — fall back to this visit's choice */
  }
  return memoryLang;
}

function serverLang(): Lang {
  return "es";
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  // Another tab changed the language
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function writeLang(l: Lang) {
  memoryLang = l;
  try {
    window.localStorage.setItem(STORAGE_KEY, l);
  } catch {
    /* storage blocked — the choice still applies for this visit */
  }
  listeners.forEach((notify) => notify());
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, readLang, serverLang);
  const t = (es: string, en: string) => (lang === "es" ? es : en);

  // Keep <html lang> in sync for screen readers, translation tools and SEO.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang: writeLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be called inside <LanguageProvider>");
  }
  return ctx;
}
