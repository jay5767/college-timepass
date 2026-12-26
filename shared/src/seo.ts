import { FEATURE_FLAGS } from "./config.js";
import { PLANNED_GAME_CATALOG, type GameMeta } from "./registry.js";

export const SITE_ORIGIN = "https://ragnarok-jay.onrender.com";
export const SITE_DEFAULT_TITLE = "RAGNAROK – Free Multiplayer Games With Friends";
export const SITE_DEFAULT_DESCRIPTION =
  "Play free multiplayer games with friends online on RAGNAROK. Enjoy Imposter, Business Cities, Word Chain, Trivia Blitz, and Carrom in your browser with no download.";
export const SITE_OG_IMAGE = `${SITE_ORIGIN}/logo.jpg`;
export const SITE_AUTHOR = "Ashutosh Pandey";

export const PRIVATE_LOCKED_GAME_IDS = new Set(["football", "tennis"]);

export const PUBLIC_GAME_CATALOG: GameMeta[] = PLANNED_GAME_CATALOG.filter(
  (g) => FEATURE_FLAGS.enabledGameIds.includes(g.id) && !PRIVATE_LOCKED_GAME_IDS.has(g.id)
);

const GAME_SEO_COPY: Record<
  string,
  { title: string; description: string; keywords: string }
> = {
  imposter: {
    title: "Imposter – Play Free Online Multiplayer Party Game | RAGNAROK",
    description:
      "Play Imposter online with friends on RAGNAROK. Give clever one-word clues, spot the hidden faker, and vote them out in this free browser party game.",
    keywords:
      "play Imposter online, Imposter multiplayer game, free online party games, social deduction browser game, RAGNAROK",
  },
  "word-chain": {
    title: "Word Chain – Play Free Multiplayer Word Game Online | RAGNAROK",
    description:
      "Play Word Chain multiplayer online with friends. Link words from the previous letter before the timer runs out in a free browser game with no download.",
    keywords:
      "play Word Chain online, Word Chain multiplayer game, free browser games with friends, word party game, RAGNAROK",
  },
  stopwatch: {
    title: "Stopwatch Challenge – Play Free Timing Game Online | RAGNAROK",
    description:
      "Play Stopwatch Challenge online with friends on RAGNAROK. Stop a hidden clock on the exact target time in this free multiplayer browser party game.",
    keywords:
      "play Stopwatch Challenge online, Stopwatch multiplayer game, free browser games with friends, timing game, RAGNAROK",
  },
  "trivia-blitz": {
    title: "Trivia Blitz – Play Free Online Multiplayer Quiz Game | RAGNAROK",
    description:
      "Play Trivia Blitz online with friends. Race the clock on world and India quiz questions in a fast, free multiplayer browser game with zero sign-up.",
    keywords:
      "play Trivia Blitz online, Trivia Blitz multiplayer game, free online quiz game, multiplayer browser games, RAGNAROK",
  },
  "guess-the-logo": {
    title: "Guess the Logo – Play Free Brand Quiz Game Online | RAGNAROK",
    description:
      "Play Guess the Logo online with friends on RAGNAROK. Identify blurred global and Indian brand logos faster than rivals in this free multiplayer browser game.",
    keywords:
      "play Guess the Logo online, Guess the Logo multiplayer game, logo quiz with friends, free browser games, RAGNAROK",
  },
  "emoji-decoder": {
    title: "Emoji Decoder – Play Free Emoji Party Game Online | RAGNAROK",
    description:
      "Play Emoji Decoder online with friends. Guess movies, songs, idioms, places, and food from emoji clues in a free multiplayer browser game without downloading.",
    keywords:
      "play Emoji Decoder online, Emoji Decoder multiplayer game, emoji quiz with friends, free online party games, RAGNAROK",
  },
  "flag-frenzy": {
    title: "Flag Frenzy – Play Free World Flags Quiz Online | RAGNAROK",
    description:
      "Play Flag Frenzy online with friends on RAGNAROK. Name national flags fast, dodge lookalikes, and build streaks in this free multiplayer browser game.",
    keywords:
      "play Flag Frenzy online, Flag Frenzy multiplayer game, world flags quiz online, free browser games with friends, RAGNAROK",
  },
  "spot-the-difference": {
    title: "Spot the Difference – Play Free Visual Puzzle Online | RAGNAROK",
    description:
      "Play Spot the Difference online with friends or solo. Find hidden object changes across illustrated scenes in a free multiplayer browser game with no download.",
    keywords:
      "play Spot the Difference online, Spot the Difference multiplayer game, free browser puzzle game, RAGNAROK",
  },
  "higher-or-lower": {
    title: "Higher or Lower – Play Free Stat Guessing Game Online | RAGNAROK",
    description:
      "Play Higher or Lower online with friends on RAGNAROK. Compare real-world stats and survive the streak in this free multiplayer browser party game.",
    keywords:
      "play Higher or Lower online, Higher or Lower multiplayer game, stat guessing game, free browser games with friends, RAGNAROK",
  },
  "business-cities": {
    title: "Business Cities – Play Free Online Board Game | RAGNAROK",
    description:
      "Play Business Cities online with friends on RAGNAROK. Buy cities, build houses, win auctions, and trade properties in a free multiplayer browser board game.",
    keywords:
      "play Business Cities online, Business Cities multiplayer game, online monopoly style board game, free browser games with friends, RAGNAROK",
  },
  "dots-and-boxes": {
    title: "Dots & Boxes – Play Free Classic Strategy Game Online | RAGNAROK",
    description:
      "Play Dots & Boxes online with 2–8 friends on RAGNAROK. Connect dots, chain box captures for extra turns, and win in this free browser strategy game.",
    keywords:
      "play Dots and Boxes online, Dots & Boxes multiplayer game, free browser strategy game with friends, RAGNAROK",
  },
  carrom: {
    title: "Carrom – Play Free Online Multiplayer Carrom Board | RAGNAROK",
    description:
      "Play Carrom online with friends or AI on RAGNAROK. Pocket coins and the Queen with realistic physics in a free multiplayer browser game with no download.",
    keywords:
      "play Carrom online, Carrom multiplayer game, free carrom board browser game, play games with friends online, RAGNAROK",
  },
};

export interface RouteSeoMeta {
  title: string;
  description: string;
  keywords: string;
  author: string;
  canonical: string;
  robots: "index, follow" | "noindex, nofollow";
  googlebot: "index, follow" | "noindex, nofollow";
  ogType: "website" | "article";
  ogLocale: string;
  ogImage: string;
  ogImageAlt: string;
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
  inLanguage: "en",
};

const ORGANIZATION_SCHEMA: Record<string, unknown> = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "RAGNAROK",
  url: `${SITE_ORIGIN}/`,
  logo: SITE_OG_IMAGE,
  founder: {
    "@type": "Person",
    name: SITE_AUTHOR,
  },
};

function buildWebPageSchema(title: string, description: string, url: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: title,
    description,
    url,
    inLanguage: "en",
    isPartOf: {
      "@type": "WebSite",
      name: "RAGNAROK",
      url: `${SITE_ORIGIN}/`,
    },
  };
}

function buildBreadcrumbSchema(items: Array<{ name: string; item: string }>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((entry, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: entry.name,
      item: entry.item,
    })),
  };
}

function buildVideoGameSchema(game: GameMeta, description: string): Record<string, unknown> {
  const canonical = `${SITE_ORIGIN}/games/${game.id}`;
  return {
    "@context": "https://schema.org",
    "@type": "VideoGame",
    name: game.name,
    description,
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
    const canonical = `${SITE_ORIGIN}/`;
    return {
      title: SITE_DEFAULT_TITLE,
      description: SITE_DEFAULT_DESCRIPTION,
      keywords:
        "play multiplayer games online, free browser games with friends, online multiplayer games, free online party games, multiplayer browser games without downloading, RAGNAROK",
      author: SITE_AUTHOR,
      canonical,
      robots: "index, follow",
      googlebot: "index, follow",
      ogType: "website",
      ogLocale: "en_US",
      ogImage: SITE_OG_IMAGE,
      ogImageAlt: "RAGNAROK – Free Multiplayer Games With Friends",
      jsonLd: [
        WEBSITE_SCHEMA,
        ORGANIZATION_SCHEMA,
        buildWebPageSchema(SITE_DEFAULT_TITLE, SITE_DEFAULT_DESCRIPTION, canonical),
      ],
      isKnownRoute: true,
    };
  }

  if (pathname === "/about") {
    const title = "About RAGNAROK – Free Browser Games With Friends";
    const description =
      "Meet Ashutosh Pandey, creator of RAGNAROK. Learn how to play free multiplayer browser games with friends, download the app, or send feedback anytime.";
    const canonical = `${SITE_ORIGIN}/about`;
    return {
      title,
      description,
      keywords:
        "About RAGNAROK, Ashutosh Pandey, free browser games with friends, online multiplayer games, RAGNAROK app",
      author: SITE_AUTHOR,
      canonical,
      robots: "index, follow",
      googlebot: "index, follow",
      ogType: "website",
      ogLocale: "en_US",
      ogImage: SITE_OG_IMAGE,
      ogImageAlt: "About RAGNAROK by Ashutosh Pandey",
      jsonLd: [
        WEBSITE_SCHEMA,
        ORGANIZATION_SCHEMA,
        buildWebPageSchema(title, description, canonical),
        buildBreadcrumbSchema([
          { name: "Home", item: `${SITE_ORIGIN}/` },
          { name: "About", item: canonical },
        ]),
      ],
      isKnownRoute: true,
    };
  }

  if (pathname === "/privacy") {
    const title = "Privacy Policy – RAGNAROK";
    const description =
      "Read the RAGNAROK Privacy Policy to see how optional sign-in profiles, display names, avatars, match records, and security logs are handled safely.";
    const canonical = `${SITE_ORIGIN}/privacy`;
    return {
      title,
      description,
      keywords: "RAGNAROK privacy policy, multiplayer game privacy, account data",
      author: SITE_AUTHOR,
      canonical,
      robots: "index, follow",
      googlebot: "index, follow",
      ogType: "article",
      ogLocale: "en_US",
      ogImage: SITE_OG_IMAGE,
      ogImageAlt: "RAGNAROK Privacy Policy",
      jsonLd: [
        buildWebPageSchema(title, description, canonical),
        buildBreadcrumbSchema([
          { name: "Home", item: `${SITE_ORIGIN}/` },
          { name: "Privacy Policy", item: canonical },
        ]),
      ],
      isKnownRoute: true,
    };
  }

  if (pathname === "/terms") {
    const title = "Terms of Use – RAGNAROK";
    const description =
      "Review the RAGNAROK Terms of Use, fair-play rules, and community guidelines for playing free online multiplayer games in your browser or app.";
    const canonical = `${SITE_ORIGIN}/terms`;
    return {
      title,
      description,
      keywords: "RAGNAROK terms of use, multiplayer game rules, fair play",
      author: SITE_AUTHOR,
      canonical,
      robots: "index, follow",
      googlebot: "index, follow",
      ogType: "article",
      ogLocale: "en_US",
      ogImage: SITE_OG_IMAGE,
      ogImageAlt: "RAGNAROK Terms of Use",
      jsonLd: [
        buildWebPageSchema(title, description, canonical),
        buildBreadcrumbSchema([
          { name: "Home", item: `${SITE_ORIGIN}/` },
          { name: "Terms of Use", item: canonical },
        ]),
      ],
      isKnownRoute: true,
    };
  }

  if (pathname.startsWith("/games/")) {
    const gameId = pathname.slice("/games/".length).split("/")[0] ?? "";
    const game = PUBLIC_GAME_CATALOG.find((g) => g.id === gameId);
    if (game) {
      const copy = GAME_SEO_COPY[game.id];
      const canonical = `${SITE_ORIGIN}/games/${game.id}`;
      const title = copy?.title ?? `${game.name} – Play Free Online | RAGNAROK`;
      const description =
        copy?.description ?? `${game.description} ${game.howToPlay.summary}`;
      const keywords =
        copy?.keywords ??
        `play ${game.name} online, ${game.name} multiplayer game, free browser games with friends, RAGNAROK`;
      return {
        title,
        description,
        keywords,
        author: SITE_AUTHOR,
        canonical,
        robots: "index, follow",
        googlebot: "index, follow",
        ogType: "website",
        ogLocale: "en_US",
        ogImage: SITE_OG_IMAGE,
        ogImageAlt: `${game.name} on RAGNAROK`,
        jsonLd: [
          WEBSITE_SCHEMA,
          buildWebPageSchema(title, description, canonical),
          buildBreadcrumbSchema([
            { name: "Home", item: `${SITE_ORIGIN}/` },
            { name: game.name, item: canonical },
          ]),
          buildVideoGameSchema(game, description),
        ],
        isKnownRoute: true,
      };
    }
  }

  if (
    pathname === "/create" ||
    pathname === "/join" ||
    pathname === "/profile" ||
    pathname === "/friends" ||
    pathname === "/notifications" ||
    pathname === "/messages" ||
    pathname.startsWith("/messages/") ||
    pathname === "/servers" ||
    pathname.startsWith("/servers/") ||
    pathname === "/voice" ||
    pathname.startsWith("/voice/") ||
    pathname === "/groups" ||
    pathname.startsWith("/groups/") ||
    pathname.startsWith("/r/")
  ) {
    return {
      title: `${pathname.startsWith("/r/") ? "Join Room" : "RAGNAROK"} – Free Multiplayer Games`,
      description: SITE_DEFAULT_DESCRIPTION,
      keywords: "RAGNAROK, multiplayer room, party games",
      author: SITE_AUTHOR,
      canonical: `${SITE_ORIGIN}/`,
      robots: "noindex, nofollow",
      googlebot: "noindex, nofollow",
      ogType: "website",
      ogLocale: "en_US",
      ogImage: SITE_OG_IMAGE,
      ogImageAlt: "RAGNAROK – Free Multiplayer Games With Friends",
      jsonLd: WEBSITE_SCHEMA,
      isKnownRoute: true,
    };
  }

  return {
    title: "Page Not Found – RAGNAROK",
    description: SITE_DEFAULT_DESCRIPTION,
    keywords: "RAGNAROK",
    author: SITE_AUTHOR,
    canonical: `${SITE_ORIGIN}/`,
    robots: "noindex, nofollow",
    googlebot: "noindex, nofollow",
    ogType: "website",
    ogLocale: "en_US",
    ogImage: SITE_OG_IMAGE,
    ogImageAlt: "RAGNAROK – Free Multiplayer Games With Friends",
    jsonLd: WEBSITE_SCHEMA,
    isKnownRoute: false,
  };
}
