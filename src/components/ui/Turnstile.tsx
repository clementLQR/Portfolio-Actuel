import { useEffect, useRef, useState } from "react";
import { useThemeStore } from "../../store/useThemeStore";

// Widget anti-robots Cloudflare Turnstile. Le script n'est chargé que sur la page qui l'affiche.
// Il reste invisible, sauf quand Cloudflare demande au visiteur de cocher une case.
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

interface TurnstileOptions {
  sitekey: string;
  theme: "light" | "dark";
  language: string;
  size: "flexible";
  appearance: "always" | "execute" | "interaction-only";
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
  "before-interactive-callback": () => void;
  "after-interactive-callback": () => void;
}

interface TurnstileApi {
  render: (element: HTMLElement, options: TurnstileOptions) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile absent")));
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error("Turnstile n'a pas pu être chargé"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

interface Props {
  /** Jeton à envoyer au serveur, ou null quand il n'y en a pas (ou plus) */
  onToken: (token: string | null) => void;
  /** Changer cette valeur relance une vérification (un jeton ne sert qu'une fois) */
  resetSignal: number;
}

export function Turnstile({ onToken, resetSignal }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const theme = useThemeStore((s) => s.theme);
  // Vrai quand Cloudflare affiche la case à cocher ; sinon le conteneur sort du flux (aucun espace)
  const [interactive, setInteractive] = useState(false);

  // Rendu du widget, refait au changement de thème
  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        widgetRef.current = api.render(containerRef.current, {
          sitekey: SITE_KEY,
          theme,
          language: "fr",
          size: "flexible",
          // Invisible pour un visiteur normal : la case n'apparaît que si Cloudflare a un doute
          appearance: "interaction-only",
          callback: (token) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
          "before-interactive-callback": () => setInteractive(true),
          "after-interactive-callback": () => setInteractive(false),
        });
      })
      .catch(() => onTokenRef.current(null));
    return () => {
      cancelled = true;
      if (widgetRef.current) window.turnstile?.remove(widgetRef.current);
      widgetRef.current = null;
      onTokenRef.current(null);
    };
  }, [theme]);

  useEffect(() => {
    if (resetSignal === 0 || !widgetRef.current) return;
    onTokenRef.current(null);
    window.turnstile?.reset(widgetRef.current);
  }, [resetSignal]);

  if (!SITE_KEY) return null;
  return <div ref={containerRef} className={interactive ? "turnstile" : "turnstile turnstile--idle"} />;
}
