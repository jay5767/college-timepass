import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { getRouteSeoMeta } from "@ctp/shared";

function setMetaTag(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setCanonical(href: string) {
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function setJsonLd(data: unknown) {
  let el = document.getElementById("ragnarok-ld-json") as HTMLScriptElement | null;
  if (!el) {
    el = document.createElement("script");
    el.id = "ragnarok-ld-json";
    el.type = "application/ld+json";
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

export function RouteSeoSync() {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = getRouteSeoMeta(pathname);
    document.title = meta.title;
    setMetaTag("name", "description", meta.description);
    setMetaTag("name", "keywords", meta.keywords);
    setMetaTag("name", "author", meta.author);
    setMetaTag("name", "robots", meta.robots);
    setMetaTag("name", "googlebot", meta.googlebot);
    setCanonical(meta.canonical);
    setMetaTag("property", "og:type", meta.ogType);
    setMetaTag("property", "og:locale", meta.ogLocale);
    setMetaTag("property", "og:title", meta.title);
    setMetaTag("property", "og:description", meta.description);
    setMetaTag("property", "og:url", meta.canonical);
    setMetaTag("property", "og:image", meta.ogImage);
    setMetaTag("property", "og:image:alt", meta.ogImageAlt);
    setMetaTag("name", "twitter:title", meta.title);
    setMetaTag("name", "twitter:description", meta.description);
    setMetaTag("name", "twitter:image", meta.ogImage);
    setMetaTag("name", "twitter:image:alt", meta.ogImageAlt);
    setJsonLd(meta.jsonLd);
  }, [pathname]);

  return null;
}
