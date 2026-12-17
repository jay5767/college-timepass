import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  GeneratedPuzzle,
  HitCircle,
  MutationKind,
  ShapeDef,
  SpotDifficulty,
  SpotDifferenceSecret,
  SpotObjectTemplate,
  SpotPictureStyle,
  SpotSceneTemplate,
  SpotTemplatesData,
  ZoneTag,
} from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const CANVAS_WIDTH = 640;
export const CANVAS_HEIGHT = 480;
export const MIN_TARGET_RADIUS_PX = 36;

interface LandmarkPhotoRecord {
  id: string;
  name: string;
  country: string;
  imageFile: string;
  attribution: string;
}

interface CuratedPuzzleRecord {
  id: string;
  name: string;
  width: number;
  height: number;
  imageA: string;
  imageB: string;
  differences: Array<{
    id: string;
    label: string;
    description: string;
    normX: number;
    normY: number;
    normRadius: number;
  }>;
}

let cachedTemplates: SpotTemplatesData | null = null;
let cachedPhotos: LandmarkPhotoRecord[] | null = null;
let cachedCurated: CuratedPuzzleRecord[] | null = null;

function resolveDataFile(subpath: string[]): string {
  const candidates = [
    path.resolve(process.cwd(), "data", ...subpath),
    path.resolve(process.cwd(), "..", "data", ...subpath),
    path.resolve(__dirname, "..", "..", "..", "..", "data", ...subpath),
    path.resolve(__dirname, "..", "..", "..", "data", ...subpath),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return file;
  }
  throw new Error(`Unable to locate /data/${subpath.join("/")}`);
}

export function loadSpotTemplates(): SpotTemplatesData {
  if (cachedTemplates) return cachedTemplates;
  const raw = fs.readFileSync(resolveDataFile(["spot", "templates.json"]), "utf8");
  cachedTemplates = JSON.parse(raw) as SpotTemplatesData;
  return cachedTemplates;
}

export function loadVerifiedPhotos(): LandmarkPhotoRecord[] {
  if (cachedPhotos) return cachedPhotos;
  const raw = fs.readFileSync(resolveDataFile(["geo", "landmarks.json"]), "utf8");
  const parsed = JSON.parse(raw) as { landmarks: LandmarkPhotoRecord[] };
  cachedPhotos = parsed.landmarks;
  return cachedPhotos;
}

export function loadCuratedPuzzles(): CuratedPuzzleRecord[] {
  if (cachedCurated) return cachedCurated;
  const raw = fs.readFileSync(resolveDataFile(["spot", "curated.json"]), "utf8");
  const parsed = JSON.parse(raw) as { puzzles: CuratedPuzzleRecord[] };
  cachedCurated = parsed.puzzles;
  return cachedCurated;
}

/** Deterministic PRNG (Mulberry32) so puzzles are reproducible from a seed. */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]!;
}

function shuffle<T>(rng: () => number, items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

interface PlacedItem {
  uid: string;
  template: SpotObjectTemplate;
  x: number;
  y: number;
  scale: number;
  flipX: boolean;
  colorOffset: number;
  zone: ZoneTag;
}

function yRangeForZone(
  zone: ZoneTag,
  scene: SpotSceneTemplate
): [number, number] {
  const h = scene.horizonY;
  switch (zone) {
    case "sky":
      return [42, Math.max(85, h - 34)];
    case "horizon":
      return [Math.max(55, h - 22), Math.min(CANVAS_HEIGHT - 55, h + 16)];
    case "ground":
      return [Math.min(CANVAS_HEIGHT - 95, h + 38), CANVAS_HEIGHT - 40];
    case "indoor":
      return [62, CANVAS_HEIGHT - 44];
    case "underwater":
    case "space":
      return [48, CANVAS_HEIGHT - 44];
  }
}

function isFreeSpot(
  x: number,
  y: number,
  radius: number,
  placed: PlacedItem[],
  extraClearance = 10
): boolean {
  if (x < 40 || x > CANVAS_WIDTH - 40 || y < 38 || y > CANVAS_HEIGHT - 38) {
    return false;
  }
  for (const item of placed) {
    const minDist = radius + item.template.radius * item.scale + extraClearance;
    const dx = x - item.x;
    const dy = y - item.y;
    if (dx * dx + dy * dy < minDist * minDist) {
      return false;
    }
  }
  return true;
}

function resolveColor(
  role: ShapeDef["role"],
  palette: string[],
  offset: number
): string {
  const len = palette.length;
  const mod = (idx: number) => ((idx % len) + len) % len;
  switch (role) {
    case "primary":
      return palette[mod(offset)]!;
    case "secondary":
      return palette[mod(offset + 1)]!;
    case "accent":
      return palette[mod(offset + 2)]!;
    case "detail":
      return palette[len - 1]!;
  }
}

function renderShape(
  shape: ShapeDef,
  palette: string[],
  offset: number
): string {
  const color = resolveColor(shape.role, palette, offset);
  const strokeAttrs =
    shape.kind !== "line" && shape.strokeOnly
      ? `fill="none" stroke="${color}" stroke-width="${shape.strokeWidth ?? 2}" stroke-linecap="round" stroke-linejoin="round"`
      : `fill="${color}"`;

  switch (shape.kind) {
    case "circle":
      return `<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" ${strokeAttrs}/>`;
    case "ellipse":
      return `<ellipse cx="${shape.cx}" cy="${shape.cy}" rx="${shape.rx}" ry="${shape.ry}" ${strokeAttrs}/>`;
    case "rect":
      return `<rect x="${shape.x}" y="${shape.y}" width="${shape.w}" height="${shape.h}" ${
        shape.rx ? `rx="${shape.rx}" ` : ""
      }${strokeAttrs}/>`;
    case "polygon":
      return `<polygon points="${shape.points}" ${strokeAttrs}/>`;
    case "path":
      return `<path d="${shape.d}" ${strokeAttrs}/>`;
    case "line":
      return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" stroke="${color}" stroke-width="${shape.strokeWidth}" stroke-linecap="round"/>`;
  }
}

function renderPlacedItem(item: PlacedItem, palette: string[]): string {
  const flipPart = item.flipX ? " scale(-1,1)" : "";
  const shapesMarkup = item.template.shapes
    .map((s) => renderShape(s, palette, item.colorOffset))
    .join("");
  return `<g transform="translate(${item.x.toFixed(1)},${item.y.toFixed(1)}) scale(${item.scale.toFixed(
    2
  )})${flipPart}">${shapesMarkup}</g>`;
}

function renderSceneSvg(
  scene: SpotSceneTemplate,
  items: PlacedItem[],
  ambientSeeds: number[]
): string {
  const starsOrDots =
    scene.id === "space"
      ? ambientSeeds
          .map(
            (v, idx) =>
              `<circle cx="${((idx * 89 + v * 200) % (CANVAS_WIDTH - 20)) + 10}" cy="${
                ((idx * 53 + v * 140) % Math.max(120, scene.horizonY - 20)) + 10
              }" r="${idx % 3 === 0 ? 1.8 : 1.1}" fill="#E2E8F0" opacity="0.55"/>`
          )
          .join("")
      : "";

  const floorLines = scene.floorLines
    ? [1, 2, 3]
        .map((n) => {
          const y = scene.horizonY + n * 58;
          return `<line x1="0" y1="${y}" x2="${CANVAS_WIDTH}" y2="${y}" stroke="${scene.backdropColor ?? "#D6D3D1"}" stroke-width="1.5" opacity="0.65"/>`;
        })
        .join("")
    : "";

  const backdrop = scene.backdropPath
    ? `<path d="${scene.backdropPath}" fill="${scene.backdropColor ?? "#CBD5E1"}"/>`
    : "";

  const sorted = [...items].sort((a, b) => a.y - b.y);
  const itemsMarkup = sorted.map((it) => renderPlacedItem(it, scene.palette)).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
  <rect x="0" y="0" width="${CANVAS_WIDTH}" height="${scene.horizonY}" fill="${scene.skyColor}"/>
  <rect x="0" y="${scene.horizonY}" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT - scene.horizonY}" fill="${scene.groundColor}"/>
  ${starsOrDots}
  ${backdrop}
  ${floorLines}
  ${itemsMarkup}
</svg>`;
}

export function diffCountForDifficulty(difficulty: SpotDifficulty): number {
  switch (difficulty) {
    case "easy":
      return 5;
    case "medium":
      return 7;
    case "hard":
      return 10;
  }
}

function generatePhotoSpotPuzzle(options: {
  seed: number;
  difficulty: SpotDifficulty;
  excludeSceneIds: string[];
}): GeneratedPuzzle {
  const { seed, difficulty, excludeSceneIds } = options;
  const rng = createRng(seed);
  const photos = loadVerifiedPhotos();

  const freshPhotos = photos.filter((p) => !excludeSceneIds.includes(p.id));
  const photo = pick(rng, freshPhotos.length > 0 ? freshPhotos : photos);
  const uid = `sp${(seed >>> 0).toString(36)}`;

  const targetCount = diffCountForDifficulty(difficulty);
  const minDist = difficulty === "hard" ? 82 : 96;
  const patchRadius = difficulty === "hard" ? 32 : difficulty === "medium" ? 38 : 42;
  const hitRadius = Math.max(42, patchRadius + 8);

  const centers: Array<{ cx: number; cy: number }> = [];
  for (let attempt = 0; attempt < 400 && centers.length < targetCount; attempt++) {
    // Concentrate spots in the focal 70% where landmarks & foreground detail live
    const cx = Math.round(randRange(rng, 105, CANVAS_WIDTH - 105));
    const cy = Math.round(randRange(rng, 105, CANVAS_HEIGHT - 85));
    const tooClose = centers.some(
      (c) => Math.hypot(c.cx - cx, c.cy - cy) < minDist
    );
    if (!tooClose) centers.push({ cx, cy });
  }

  // Fallback fill on focal grid if random scattering fell short
  if (centers.length < targetCount) {
    const cols = 4;
    const rows = 3;
    for (let rIdx = 0; rIdx < rows && centers.length < targetCount; rIdx++) {
      for (let cIdx = 0; cIdx < cols && centers.length < targetCount; cIdx++) {
        const cx = Math.round(115 + (cIdx * (CANVAS_WIDTH - 230)) / (cols - 1));
        const cy = Math.round(115 + (rIdx * (CANVAS_HEIGHT - 205)) / (rows - 1));
        if (!centers.some((c) => Math.hypot(c.cx - cx, c.cy - cy) < 75)) {
          centers.push({ cx, cy });
        }
      }
    }
  }

  const mutationKinds: Array<{
    kind: MutationKind;
    title: string;
    describe: (idx: number) => string;
  }> = [
    {
      kind: "photo_recolor",
      title: "Color Shift",
      describe: () => "Region hue & color shifted",
    },
    {
      kind: "photo_flip",
      title: "Mirrored Detail",
      describe: () => "Section horizontally mirrored",
    },
    {
      kind: "photo_erase",
      title: "Retouched Patch",
      describe: () => "Detail blended with nearby texture",
    },
    {
      kind: "photo_zoom",
      title: "Magnified Detail",
      describe: () => "Section subtly zoomed in",
    },
    {
      kind: "photo_bw",
      title: "Color Drained",
      describe: () => "Spot desaturated / faded",
    },
    {
      kind: "photo_bright",
      title: "Lighting Shift",
      describe: () => "Contrast & exposure altered",
    },
  ];

  const defsParts: string[] = [
    `<filter id="${uid}-hue"><feColorMatrix type="hueRotate" values="145"/><feColorMatrix type="saturate" values="1.85"/></filter>`,
    `<filter id="${uid}-bw"><feColorMatrix type="saturate" values="0.05"/><feComponentTransfer><feFuncR type="linear" slope="1.3" intercept="-0.15"/><feFuncG type="linear" slope="1.3" intercept="-0.15"/><feFuncB type="linear" slope="1.3" intercept="-0.15"/></feComponentTransfer></filter>`,
    `<filter id="${uid}-bright"><feComponentTransfer><feFuncR type="linear" slope="1.65" intercept="-0.25"/><feFuncG type="linear" slope="1.45" intercept="-0.18"/><feFuncB type="linear" slope="1.25" intercept="-0.12"/></feComponentTransfer></filter>`,
  ];

  const patchLayers: string[] = [];
  const differences: SpotDifferenceSecret[] = [];
  const safeHref = photo.imageFile.replace(/"/g, "&quot;");

  centers.forEach((pt, idx) => {
    const spec = mutationKinds[idx % mutationKinds.length]!;
    const gradId = `${uid}-g${idx}`;
    const maskId = `${uid}-m${idx}`;

    defsParts.push(
      `<radialGradient id="${gradId}" cx="50%" cy="50%" r="50%"><stop offset="68%" stop-color="white"/><stop offset="100%" stop-color="black"/></radialGradient>`,
      `<mask id="${maskId}"><circle cx="${pt.cx}" cy="${pt.cy}" r="${patchRadius}" fill="url(#${gradId})"/></mask>`
    );

    const baseImg = `<image href="${safeHref}" x="0" y="0" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>`;

    if (spec.kind === "photo_recolor") {
      patchLayers.push(
        `<g mask="url(#${maskId})" filter="url(#${uid}-hue)">${baseImg}</g>`
      );
    } else if (spec.kind === "photo_bw") {
      patchLayers.push(
        `<g mask="url(#${maskId})" filter="url(#${uid}-bw)">${baseImg}</g>`
      );
    } else if (spec.kind === "photo_bright") {
      patchLayers.push(
        `<g mask="url(#${maskId})" filter="url(#${uid}-bright)">${baseImg}</g>`
      );
    } else if (spec.kind === "photo_flip") {
      patchLayers.push(
        `<g mask="url(#${maskId})"><g transform="translate(${2 * pt.cx},0) scale(-1,1)">${baseImg}</g></g>`
      );
    } else if (spec.kind === "photo_zoom") {
      patchLayers.push(
        `<g mask="url(#${maskId})"><g transform="translate(${pt.cx},${pt.cy}) scale(1.48) translate(${-pt.cx},${-pt.cy})">${baseImg}</g></g>`
      );
    } else {
      // photo_erase: clone neighboring texture over (cx, cy)
      const shiftX = pt.cx > CANVAS_WIDTH / 2 ? -68 : 68;
      const shiftY = pt.cy > CANVAS_HEIGHT / 2 ? -42 : 42;
      patchLayers.push(
        `<g mask="url(#${maskId})"><g transform="translate(${shiftX},${shiftY})">${baseImg}</g></g>`
      );
    }

    differences.push({
      id: `diff-${idx + 1}`,
      label: spec.title,
      kind: spec.kind,
      description: spec.describe(idx),
      hitboxes: [{ cx: pt.cx, cy: pt.cy, radius: hitRadius }],
      normX: pt.cx / CANVAS_WIDTH,
      normY: pt.cy / CANVAS_HEIGHT,
      normRadius: hitRadius / CANVAS_WIDTH,
    });
  });

  const svgA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
  <image href="${safeHref}" x="0" y="0" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>
</svg>`;

  const svgB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
  <defs>${defsParts.join("")}</defs>
  <image href="${safeHref}" x="0" y="0" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}" preserveAspectRatio="xMidYMid slice"/>
  ${patchLayers.join("")}
</svg>`;

  return {
    sceneId: photo.id,
    sceneName: `${photo.name} (${photo.country})`,
    attribution: photo.attribution,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    svgA,
    svgB,
    differences,
  };
}

function generateCuratedSpotPuzzle(options: {
  seed: number;
  excludeSceneIds: string[];
}): GeneratedPuzzle {
  const { seed, excludeSceneIds } = options;
  const rng = createRng(seed);
  const all = loadCuratedPuzzles();
  const fresh = all.filter((p) => !excludeSceneIds.includes(p.id));
  const picked = pick(rng, fresh.length > 0 ? fresh : all);

  const differences: SpotDifferenceSecret[] = picked.differences.map((d) => {
    const cx = d.normX * CANVAS_WIDTH;
    const cy = d.normY * CANVAS_HEIGHT;
    const hr = Math.max(MIN_TARGET_RADIUS_PX, Math.round(d.normRadius * CANVAS_WIDTH));
    return {
      id: d.id,
      label: d.label,
      kind: "curated_edit",
      description: d.description,
      hitboxes: [{ cx, cy, radius: hr }],
      normX: d.normX,
      normY: d.normY,
      normRadius: hr / CANVAS_WIDTH,
    };
  });

  return {
    sceneId: picked.id,
    sceneName: picked.name,
    imageUrlA: picked.imageA,
    imageUrlB: picked.imageB,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    svgA: "",
    svgB: "",
    differences,
  };
}

export function generateSpotPuzzle(options: {
  seed: number;
  difficulty: SpotDifficulty;
  pictureStyle?: SpotPictureStyle;
  excludeSceneIds?: string[];
}): GeneratedPuzzle {
  const {
    seed,
    difficulty,
    pictureStyle = "curated",
    excludeSceneIds = [],
  } = options;

  if (pictureStyle === "curated") {
    return generateCuratedSpotPuzzle({ seed, excludeSceneIds });
  }

  if (pictureStyle === "photos") {
    return generatePhotoSpotPuzzle({ seed, difficulty, excludeSceneIds });
  }

  const rng = createRng(seed);
  const data = loadSpotTemplates();

  const freshScenes = data.scenes.filter((s) => !excludeSceneIds.includes(s.id));
  const scene = pick(rng, freshScenes.length > 0 ? freshScenes : data.scenes);

  const objectById = new Map(data.objects.map((o) => [o.id, o]));
  const eligible = data.objects.filter((o) =>
    o.zones.some((z) => scene.zonesAllowed.includes(z))
  );

  const baseCount = difficulty === "easy" ? 24 : difficulty === "medium" ? 29 : 34;

  const placedA: PlacedItem[] = [];
  const shuffledPool = shuffle(rng, eligible);
  let poolIdx = 0;

  for (let attempt = 0; attempt < 260 && placedA.length < baseCount; attempt++) {
    const tpl = shuffledPool[poolIdx % shuffledPool.length]!;
    poolIdx++;

    const validZones = tpl.zones.filter((z) => scene.zonesAllowed.includes(z));
    if (validZones.length === 0) continue;
    const zone = pick(rng, validZones);
    const [yMin, yMax] = yRangeForZone(zone, scene);

    const scaleJitter =
      difficulty === "easy"
        ? randRange(rng, 0.98, 1.16)
        : difficulty === "medium"
        ? randRange(rng, 0.9, 1.12)
        : randRange(rng, 0.82, 1.08);
    const scale = Number((tpl.defaultScale * scaleJitter).toFixed(2));
    const r = tpl.radius * scale;

    const x = randRange(rng, 48, CANVAS_WIDTH - 48);
    const y = randRange(rng, yMin, yMax);

    if (!isFreeSpot(x, y, r, placedA, 14)) continue;

    placedA.push({
      uid: `obj-${placedA.length}`,
      template: tpl,
      x,
      y,
      scale,
      flipX: tpl.canFlip && rng() < 0.35,
      colorOffset: Math.floor(rng() * (scene.palette.length - 1)),
      zone,
    });
  }

  const targetDiffs = diffCountForDifficulty(difficulty);
  const placedB: PlacedItem[] = placedA.map((item) => ({ ...item }));
  const mutatedUids = new Set<string>();
  const differences: SpotDifferenceSecret[] = [];

  const allKinds: MutationKind[] = [
    "remove",
    "add",
    "move",
    "resize",
    "recolor",
    "flip",
    "replace",
  ];
  const subtleBonusKinds: MutationKind[] =
    difficulty === "easy"
      ? ["remove", "add", "recolor", "replace", "move", "resize"]
      : allKinds;

  const diffRadiusFor = (item: PlacedItem): number =>
    Math.max(MIN_TARGET_RADIUS_PX, Math.round(item.template.radius * item.scale + 12));

  let guard = 0;
  while (differences.length < targetDiffs && guard < 180) {
    guard++;
    const kind = subtleBonusKinds[(differences.length + guard) % subtleBonusKinds.length]!;

    if (kind === "add") {
      const tpl = pick(rng, eligible);
      const validZones = tpl.zones.filter((z) => scene.zonesAllowed.includes(z));
      if (validZones.length === 0) continue;
      const zone = pick(rng, validZones);
      const [yMin, yMax] = yRangeForZone(zone, scene);
      const scale = Number(
        (tpl.defaultScale * (difficulty === "hard" ? 0.88 : 1.05)).toFixed(2)
      );
      const x = randRange(rng, 52, CANVAS_WIDTH - 52);
      const y = randRange(rng, yMin, yMax);
      const itemR = tpl.radius * scale;
      if (!isFreeSpot(x, y, itemR, placedA, 16) || !isFreeSpot(x, y, itemR, placedB, 16)) {
        continue;
      }
      const newItem: PlacedItem = {
        uid: `added-${differences.length}`,
        template: tpl,
        x,
        y,
        scale,
        flipX: tpl.canFlip && rng() < 0.3,
        colorOffset: Math.floor(rng() * (scene.palette.length - 1)),
        zone,
      };
      placedB.push(newItem);
      const hr = diffRadiusFor(newItem);
      differences.push({
        id: `diff-${differences.length + 1}`,
        label: tpl.name,
        kind: "add",
        description: `Extra ${tpl.name} added`,
        hitboxes: [{ cx: x, cy: y, radius: hr }],
        normX: x / CANVAS_WIDTH,
        normY: y / CANVAS_HEIGHT,
        normRadius: hr / CANVAS_WIDTH,
      });
      continue;
    }

    const candidates = placedB.filter((it) => !mutatedUids.has(it.uid));
    if (candidates.length === 0) break;
    const item = pick(rng, candidates);
    const bIdx = placedB.findIndex((it) => it.uid === item.uid);
    if (bIdx === -1) continue;

    if (kind === "remove") {
      mutatedUids.add(item.uid);
      const hr = diffRadiusFor(item);
      placedB.splice(bIdx, 1);
      differences.push({
        id: `diff-${differences.length + 1}`,
        label: item.template.name,
        kind: "remove",
        description: `${item.template.name} vanished`,
        hitboxes: [{ cx: item.x, cy: item.y, radius: hr }],
        normX: item.x / CANVAS_WIDTH,
        normY: item.y / CANVAS_HEIGHT,
        normRadius: hr / CANVAS_WIDTH,
      });
    } else if (kind === "recolor") {
      if (scene.palette.length < 3) continue;
      mutatedUids.add(item.uid);
      const shift = 1 + Math.floor(rng() * Math.max(1, scene.palette.length - 2));
      item.colorOffset = (item.colorOffset + shift) % (scene.palette.length - 1);
      const hr = diffRadiusFor(item);
      differences.push({
        id: `diff-${differences.length + 1}`,
        label: item.template.name,
        kind: "recolor",
        description: `${item.template.name} changed colors`,
        hitboxes: [{ cx: item.x, cy: item.y, radius: hr }],
        normX: item.x / CANVAS_WIDTH,
        normY: item.y / CANVAS_HEIGHT,
        normRadius: hr / CANVAS_WIDTH,
      });
    } else if (kind === "resize") {
      mutatedUids.add(item.uid);
      const factor =
        difficulty === "easy"
          ? item.scale > 1.05
            ? 0.62
            : 1.48
          : difficulty === "medium"
          ? item.scale > 1.02
            ? 0.68
            : 1.4
          : item.scale > 1.0
          ? 0.74
          : 1.32;
      item.scale = Number(Math.max(0.55, Math.min(1.65, item.scale * factor)).toFixed(2));
      const hr = diffRadiusFor(item);
      differences.push({
        id: `diff-${differences.length + 1}`,
        label: item.template.name,
        kind: "resize",
        description: `${item.template.name} changed size`,
        hitboxes: [{ cx: item.x, cy: item.y, radius: hr }],
        normX: item.x / CANVAS_WIDTH,
        normY: item.y / CANVAS_HEIGHT,
        normRadius: hr / CANVAS_WIDTH,
      });
    } else if (kind === "flip") {
      if (!item.template.canFlip) continue;
      mutatedUids.add(item.uid);
      item.flipX = !item.flipX;
      const hr = diffRadiusFor(item);
      differences.push({
        id: `diff-${differences.length + 1}`,
        label: item.template.name,
        kind: "flip",
        description: `${item.template.name} flipped direction`,
        hitboxes: [{ cx: item.x, cy: item.y, radius: hr }],
        normX: item.x / CANVAS_WIDTH,
        normY: item.y / CANVAS_HEIGHT,
        normRadius: hr / CANVAS_WIDTH,
      });
    } else if (kind === "move") {
      const [yMin, yMax] = yRangeForZone(item.zone, scene);
      const dist = difficulty === "hard" ? randRange(rng, 28, 44) : randRange(rng, 42, 66);
      const angle = rng() * Math.PI * 2;
      const nx = item.x + Math.cos(angle) * dist;
      const ny = item.y + Math.sin(angle) * dist;
      if (ny < yMin || ny > yMax) continue;
      const others = placedB.filter((o) => o.uid !== item.uid);
      if (!isFreeSpot(nx, ny, item.template.radius * item.scale, others, 10)) continue;

      mutatedUids.add(item.uid);
      const oldX = item.x;
      const oldY = item.y;
      item.x = nx;
      item.y = ny;
      const hr = diffRadiusFor(item);
      const boxes: HitCircle[] = [
        { cx: nx, cy: ny, radius: hr },
        { cx: oldX, cy: oldY, radius: hr },
      ];
      differences.push({
        id: `diff-${differences.length + 1}`,
        label: item.template.name,
        kind: "move",
        description: `${item.template.name} shifted position`,
        hitboxes: boxes,
        normX: nx / CANVAS_WIDTH,
        normY: ny / CANVAS_HEIGHT,
        normRadius: hr / CANVAS_WIDTH,
      });
    } else if (kind === "replace") {
      const sameGroup = eligible.filter(
        (o) => o.id !== item.template.id && o.similarGroup === item.template.similarGroup
      );
      const sameZone = eligible.filter(
        (o) =>
          o.id !== item.template.id &&
          o.zones.some((z) => scene.zonesAllowed.includes(z))
      );
      const replacementPool = sameGroup.length > 0 ? sameGroup : sameZone;
      if (replacementPool.length === 0) continue;
      const nextTpl = pick(rng, replacementPool);
      const resolved = objectById.get(nextTpl.id) ?? nextTpl;

      mutatedUids.add(item.uid);
      const oldName = item.template.name;
      item.template = resolved;
      const hr = diffRadiusFor(item);
      differences.push({
        id: `diff-${differences.length + 1}`,
        label: resolved.name,
        kind: "replace",
        description: `${oldName} swapped for ${resolved.name}`,
        hitboxes: [{ cx: item.x, cy: item.y, radius: hr }],
        normX: item.x / CANVAS_WIDTH,
        normY: item.y / CANVAS_HEIGHT,
        normRadius: hr / CANVAS_WIDTH,
      });
    }
  }

  while (differences.length < targetDiffs && placedB.length > 10) {
    const candidates = placedB.filter((it) => !mutatedUids.has(it.uid));
    if (candidates.length === 0) break;
    const item = candidates[0]!;
    const idx = placedB.findIndex((it) => it.uid === item.uid);
    mutatedUids.add(item.uid);
    placedB.splice(idx, 1);
    const hr = diffRadiusFor(item);
    differences.push({
      id: `diff-${differences.length + 1}`,
      label: item.template.name,
      kind: "remove",
      description: `${item.template.name} vanished`,
      hitboxes: [{ cx: item.x, cy: item.y, radius: hr }],
      normX: item.x / CANVAS_WIDTH,
      normY: item.y / CANVAS_HEIGHT,
      normRadius: hr / CANVAS_WIDTH,
    });
  }

  const ambientSeeds = Array.from({ length: 24 }, () => rng());
  const svgA = renderSceneSvg(scene, placedA, ambientSeeds);
  const svgB = renderSceneSvg(scene, placedB, ambientSeeds);

  return {
    sceneId: scene.id,
    sceneName: scene.name,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    svgA,
    svgB,
    differences,
  };
}
