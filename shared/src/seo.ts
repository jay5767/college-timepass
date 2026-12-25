import { FEATURE_FLAGS } from "./config.js";
import { PLANNED_GAME_CATALOG, type GameMeta } from "./registry.js";

export const SITE_ORIGIN = "https://ragnarok-jay.onrender.com";
export const SITE_DEFAULT_TITLE = "RAGNAROK – Free Multiplayer Games With Friends";
export const SITE_DEFAULT_DESCRIPTION =
  "Play free instant multiplayer party games with friends on RAGNAROK — Business, Imposter, Word Chain, Trivia Blitz, Carrom, and more with zero sign-up.";
export const SITE_OG_IMAGE = `${SITE_ORIGIN}/logo.jpg`;

export const PRIVATE_LOCKED_GAME_IDS = new Set(["football", "tennis"]);

export const PUBLIC_GAME_CATALOG: GameMeta[] = PLANNED_GAME_CATALOG.filter(
  (g) => FEATURE_FLAGS.enabledGameIds.includes(g.id) && !PRIVATE_LOCKED_GAME_IDS.has(g.id)
);

export interface RouteSeoMeta {
  title: string;
  description: string;
  canonical: string;
  robots: "index, follow" | "noindex, nofollow";
  ogType: "website" | "article";
  ogImage: string;
  jsonLd: Record<string, unknown> | Array<Record<string, unknown>>;
  isKnownRoute: boolean;
}

const WEBSITE_SCHEMA: Record<string, unknown> = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "RAGNAROK",
  alternateName: "RAGNAROK – The Realm of Rivals",
  url: `${SITE_ORIGIN}/`,
  description: SITE_DEFAULT_DESCRIPTION,
};

const ORGANIZATION_SCHEMA: Record<string, unknown> = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "RAGNAROK",
  url: `${SITE_ORIGIN}/`,
  logo: SITE_OG_IMAGE,
  founder: {
    "@type": "Person",
    name: "Ashutosh Pandey",
  },
};

function buildVideoGameSchema(game: GameMeta): Record<string, unknown> {
  const canonical = `${SITE_ORIGIN}/games/${game.id}`;
  return {
    "@context": "https://schema.org",
    "@type": "VideoGame",
    name: game.name,
    description: `${game.description} ${game.howToPlay.summary}`,
    url: canonical,
    image: SITE_OG_IMAGE,
    applicationCategory: "Game",
    operatingSystem: "Web Browser",
    playMode: game.soloAllowed ? ["SinglePlayer", "MultiPlayer"] : ["MultiPlayer"],
    numberOfPlayers: {
      "@type": "QuantitativeValue",
      minValue: game.minPlayers,
      maxValue: game.maxPlayers,
    },
    publisher: {
      "@type": "Organization",
      name: "RAGNAROK",
      url: `${SITE_ORIGIN}/`,
    },
  };
}

export function getRouteSeoMeta(rawPathname: string): RouteSeoMeta {
  const pathname = rawPathname === "/" ? "/" : rawPathname.replace(/\/+$/, "");

  if (pathname === "/") {
    return {
      title: SITE_DEFAULT_TITLE,
      description: SITE_DEFAULT_DESCRIPTION,
      canonical: `${SITE_ORIGIN}/`,
      robots: "index, follow",
      ogType: "website",
      ogImage: SITE_OG_IMAGE,
      jsonLd: [WEBSITE_SCHEMA, ORGANIZATION_SCHEMA],
      isKnownRoute: true,
    };
  }

  if (pathname === "/about") {
    return {
      title: "About RAGNAROK – Multiplayer Party Games by Ashutosh Pandey",
      description:
        "Learn about RAGNAROK, built by Ashutosh Pandey to make free time fun with instant multiplayer games, downloadable PC & Android apps, and zero-setup rooms.",
      canonical: `${SITE_ORIGIN}/about`,
      robots: "index, follow",
      ogType: "website",
      ogImage: SITE_OG_IMAGE,
      jsonLd: [WEBSITE_SCHEMA, ORGANIZATION_SCHEMA],
      isKnownRoute: true,
    };
  }

  if (pathname === "/privacy") {
    return {
      title: "Privacy Policy – RAGNAROK",
      description:
        "Read how RAGNAROK handles optional accounts, display names, avatars, match history, and security logs with zero third-party ad tracking.",
      canonical: `${SITE_ORIGIN}/privacy`,
      robots: "index, follow",
      ogType: "article",
      ogImage: SITE_OG_IMAGE,
      jsonLd: WEBSITE_SCHEMA,
      isKnownRoute: true,
    };
  }

  if (pathname === "/terms") {
    return {
      title: "Terms of Use – RAGNAROK",
      description:
        "Terms of use and fair-play guidelines for RAGNAROK multiplayer browser and app games.",
      canonical: `${SITE_ORIGIN}/terms`,
      robots: "index, follow",
      ogType: "article",
      ogImage: SITE_OG_IMAGE,
      jsonLd: WEBSITE_SCHEMA,
      isKnownRoute: true,
    };
  }

  if (pathname.startsWith("/games/")) {
    const gameId = pathname.slice("/games/".length).split("/")[0] ?? "";
    const game = PUBLIC_GAME_CATALOG.find((g) => g.id === gameId);
    if (game) {
      const playerRange = `${game.minPlayers}–${game.maxPlayers} players`;
      const soloNote = game.soloAllowed ? " Play solo or online with friends." : " Play online with friends.";
      return {
        title: `${game.name} – Play Free Online (${playerRange}) | RAGNAROK`,
        description: `${game.description} ${game.howToPlay.summary}${soloNote} No sign-up required on RAGNAROK.`,
        canonical: `${SITE_ORIGIN}/games/${game.id}`,
        robots: "index, follow",
        ogType: "website",
        ogImage: SITE_OG_IMAGE,
        jsonLd: [WEBSITE_SCHEMA, buildVideoGameSchema(game)],
        isKnownRoute: true,
      };
    }
  }

  if (
    pathname === "/create" ||
    pathname === "/join" ||
    pathname === "/profile" ||
    pathname.startsWith("/r/")
  ) {
    return {
      title: `${pathname.startsWith("/r/") ? "Join Room" : "RAGNAROK"} – Free Multiplayer Games`,
      description: SITE_DEFAULT_DESCRIPTION,
      canonical: `${SITE_ORIGIN}/`,
      robots: "noindex, nofollow",
      ogType: "website",
      ogImage: SITE_OG_IMAGE,
      jsonLd: WEBSITE_SCHEMA,
      isKnownRoute: true,
    };
  }

  return {
    title: SITE_DEFAULT_TITLE,
    description: SITE_DEFAULT_DESCRIPTION,
    canonical: `${SITE_ORIGIN}/`,
    robots: "noindex, nofollow",
    ogType: "website",
    ogImage: SITE_OG_IMAGE,
    jsonLd: WEBSITE_SCHEMA,
    isKnownRoute: false,
  };
}
