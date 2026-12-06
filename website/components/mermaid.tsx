"use client";
import { use, useId, useSyncExternalStore } from "react";

// From the Fumadocs guide (https://fumadocs.dev/docs/next/markdown/mermaid): render on the client, follow the theme.
export function Mermaid({ chart }: { chart: string }) {
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  if (!isClient) return null;
  return <MermaidContent chart={chart} />;
}

const cache = new Map<string, Promise<unknown>>();

function cachePromise<T>(key: string, create: () => Promise<T>): Promise<T> {
  const cached = cache.get(key);
  if (cached) return cached as Promise<T>;
  const promise = create();
  cache.set(key, promise);
  return promise;
}

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => {
    observer.disconnect();
  };
}

function MermaidContent({ chart }: { chart: string }) {
  const id = useId();
  const theme = useSyncExternalStore<"dark" | "default">(
    subscribeTheme,
    () => (document.documentElement.classList.contains("dark") ? "dark" : "default"),
    () => "default",
  );
  const { default: mermaid } = use(cachePromise("mermaid", () => import("mermaid")));
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    fontFamily: "inherit",
    themeCSS: "margin: 1.5rem auto 0;",
    theme,
  });
  const { svg } = use(
    cachePromise(`${chart}-${theme}`, () =>
      mermaid.render(id.replaceAll(":", ""), chart.replaceAll("\\n", "\n")),
    ),
  );
  return <div className="flex justify-center" dangerouslySetInnerHTML={{ __html: svg }} />;
}
