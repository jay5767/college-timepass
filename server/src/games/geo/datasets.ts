import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  CapitalRecord,
  CountryClueRecord,
  GeoDifficulty,
  GeoMode,
  GeoSettings,
  LandmarkRecord,
  LocationPinRecord,
  PreparedGeoRound,
} from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface LoadedGeoDatasets {
  countryClues: CountryClueRecord[];
  capitals: CapitalRecord[];
  landmarks: LandmarkRecord[];
  locations: LocationPinRecord[];
  allCountryNames: string[];
}

let cachedGeo: LoadedGeoDatasets | null = null;

function resolveGeoDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "data", "geo"),
    path.resolve(process.cwd(), "..", "data", "geo"),
    path.resolve(__dirname, "..", "..", "..", "..", "data", "geo"),
    path.resolve(__dirname, "..", "..", "..", "data", "geo"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "capitals.json"))) return dir;
  }
  throw new Error("Unable to locate /data/geo datasets");
}

export function loadGeoDatasets(): LoadedGeoDatasets {
  if (cachedGeo) return cachedGeo;
  const dir = resolveGeoDir();
  const countryClues = (
    JSON.parse(fs.readFileSync(path.join(dir, "country_clues.json"), "utf8")) as {
      countries: CountryClueRecord[];
    }
  ).countries;
  const capitals = (
    JSON.parse(fs.readFileSync(path.join(dir, "capitals.json"), "utf8")) as {
      countries: CapitalRecord[];
    }
  ).countries;
  const landmarks = (
    JSON.parse(fs.readFileSync(path.join(dir, "landmarks.json"), "utf8")) as {
      landmarks: LandmarkRecord[];
    }
  ).landmarks;
  const locations = (
    JSON.parse(fs.readFileSync(path.join(dir, "locations.json"), "utf8")) as {
      locations: LocationPinRecord[];
    }
  ).locations;

  const allCountryNames = Array.from(new Set(capitals.map((c) => c.country))).sort((a, b) =>
    a.localeCompare(b)
  );

  cachedGeo = { countryClues, capitals, landmarks, locations, allCountryNames };
  return cachedGeo;
}

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function filterByDifficulty<T extends { difficulty: 1 | 2 | 3 }>(
  items: readonly T[],
  diff: GeoDifficulty
): T[] {
  const target = diff === "easy" ? 1 : diff === "medium" ? 2 : 3;
  const primary = shuffle(items.filter((x) => x.difficulty === target));
  const secondary = shuffle(items.filter((x) => x.difficulty !== target));
  return [...primary, ...secondary];
}

function buildOptions<T>(
  correctLabel: string,
  continent: string,
  pool: readonly T[],
  getLabel: (item: T) => string,
  getContinent: (item: T) => string
): { options: [string, string, string, string]; correctIndex: number } {
  const sameCont = shuffle(pool.filter((x) => getContinent(x) === continent));
  const otherCont = shuffle(pool.filter((x) => getContinent(x) !== continent));
  const distractors: string[] = [];
  const used = new Set([correctLabel.toLowerCase()]);

  for (const list of [sameCont, otherCont]) {
    for (const item of list) {
      if (distractors.length >= 3) break;
      const lbl = getLabel(item);
      if (!used.has(lbl.toLowerCase())) {
        used.add(lbl.toLowerCase());
        distractors.push(lbl);
      }
    }
  }
  const combined = shuffle([correctLabel, ...distractors.slice(0, 3)]);
  return {
    options: combined as [string, string, string, string],
    correctIndex: combined.indexOf(correctLabel),
  };
}

export function formatCoords(lat: number, lng: number): string {
  const latDir = lat >= 0 ? "N" : "S";
  const lngDir = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(2)}° ${latDir}, ${Math.abs(lng).toFixed(2)}° ${lngDir}`;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function normalizeGeoText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^the\s+/i, "")
    .replace(/[^a-z0-9]/g, "");
}

export function selectGeoDeck(settings: GeoSettings): PreparedGeoRound[] {
  const data = loadGeoDatasets();
  const cluePool = filterByDifficulty(data.countryClues, settings.difficulty);
  const capPool = filterByDifficulty(data.capitals, settings.difficulty);
  const landmarkPool = filterByDifficulty(data.landmarks, settings.difficulty);
  const locationPool = filterByDifficulty(data.locations, settings.difficulty);

  let clueCursor = 0;
  let capCursor = 0;
  let lmCursor = 0;
  let locCursor = 0;

  const modes: GeoMode[] = [];
  if (settings.mode === "mixed") {
    const order: GeoMode[] = shuffle(["country_clues", "capital", "landmark", "pin"]);
    for (let i = 0; i < settings.rounds; i++) {
      modes.push(order[i % order.length]);
    }
  } else {
    for (let i = 0; i < settings.rounds; i++) {
      modes.push(settings.mode);
    }
  }

  return modes.map((mode, idx) => {
    if (mode === "country_clues") {
      const c = cluePool[clueCursor++ % cluePool.length];
      return {
        mode,
        targetName: c.country,
        targetCountry: c.country,
        continent: c.continent,
        climate: c.climate,
        populationRange: c.populationRange,
        neighborCount: c.neighborCount,
        lat: c.lat,
        lng: c.lng,
        isoNumeric: c.isoNumeric,
        clues: c.clues,
        options: null,
        correctOptionIndex: null,
        imageFile: null,
        attribution: null,
        pinPrompt: null,
        pinIsCoordinates: false,
      };
    }

    if (mode === "capital") {
      const c = capPool[capCursor++ % capPool.length];
      const mc = buildOptions(
        c.capital,
        c.continent,
        data.capitals,
        (x) => x.capital,
        (x) => x.continent
      );
      return {
        mode,
        targetName: c.capital,
        targetCountry: c.country,
        continent: c.continent,
        climate: c.climate,
        populationRange: c.populationRange,
        neighborCount: c.neighborCount,
        lat: c.lat,
        lng: c.lng,
        isoNumeric: c.isoNumeric,
        clues: null,
        options: mc.options,
        correctOptionIndex: mc.correctIndex,
        imageFile: null,
        attribution: null,
        pinPrompt: null,
        pinIsCoordinates: false,
      };
    }

    if (mode === "landmark") {
      const l = landmarkPool[lmCursor++ % landmarkPool.length];
      const mc = buildOptions(
        l.name,
        l.continent,
        data.landmarks,
        (x) => x.name,
        (x) => x.continent
      );
      return {
        mode,
        targetName: l.name,
        targetCountry: l.country,
        continent: l.continent,
        climate: l.climate,
        populationRange: l.populationRange,
        neighborCount: l.neighborCount,
        lat: l.coordinates.lat,
        lng: l.coordinates.lng,
        isoNumeric: null,
        clues: null,
        options: mc.options,
        correctOptionIndex: mc.correctIndex,
        imageFile: l.imageFile,
        attribution: l.attribution,
        pinPrompt: null,
        pinIsCoordinates: false,
      };
    }

    // "pin" mode
    const loc = locationPool[locCursor++ % locationPool.length];
    const useCoords = settings.difficulty !== "easy" && idx % 3 === 2;
    return {
      mode: "pin",
      targetName: loc.name,
      targetCountry: loc.country,
      continent: loc.continent,
      climate: loc.climate,
      populationRange: loc.populationRange,
      neighborCount: loc.neighborCount,
      lat: loc.lat,
      lng: loc.lng,
      isoNumeric: null,
      clues: null,
      options: null,
      correctOptionIndex: null,
      imageFile: null,
      attribution: null,
      pinPrompt: useCoords ? formatCoords(loc.lat, loc.lng) : `${loc.name} (${loc.kind})`,
      pinIsCoordinates: useCoords,
    };
  });
}
