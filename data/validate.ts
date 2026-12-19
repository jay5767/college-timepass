import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { z } from "zod";

const require = createRequire(import.meta.url);
const simpleIcons = require("simple-icons") as Record<
  string,
  { slug: string; title: string; path: string; hex: string }
>;

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ImposterDatasetSchema = z.object({
  categories: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        group: z.enum(["classic", "themed"]),
        words: z
          .array(
            z.object({
              text: z.string().min(1),
              difficulty: z.enum(["easy", "medium", "hard"]),
              hint: z.string().min(3),
              aliases: z.array(z.string()),
            })
          )
          .min(60),
      })
    )
    .min(48),
});

function validateAbout() {
  const aboutPath = path.join(__dirname, "about.json");
  if (!fs.existsSync(aboutPath)) {
    throw new Error("Missing data/about.json");
  }
  const about = JSON.parse(fs.readFileSync(aboutPath, "utf8"));
  if (!about.name || typeof about.name !== "string") {
    throw new Error("data/about.json must contain a string 'name'");
  }
  console.log("data/about.json: OK");
}

function validateImposter() {
  const file = path.join(__dirname, "imposter", "categories.json");
  if (!fs.existsSync(file)) {
    console.log("data/imposter/categories.json: skipped (not created yet)");
    return;
  }
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const parsed = ImposterDatasetSchema.parse(raw);

  const catIds = new Set<string>();
  let totalWords = 0;

  for (const cat of parsed.categories) {
    if (catIds.has(cat.id)) {
      throw new Error(`Duplicate imposter category id: ${cat.id}`);
    }
    catIds.add(cat.id);

    const seenWords = new Set<string>();
    for (const w of cat.words) {
      const norm = w.text.trim().toLowerCase();
      if (seenWords.has(norm)) {
        throw new Error(`Duplicate word "${w.text}" in imposter category "${cat.id}"`);
      }
      seenWords.add(norm);
      const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`\\b${esc(norm)}\\b`, "i").test(w.hint)) {
        throw new Error(`Hint for "${w.text}" in "${cat.id}" contains the secret word`);
      }
      totalWords++;
    }
  }
  console.log(
    `data/imposter/categories.json: OK (${parsed.categories.length} categories, ${totalWords} words)`
  );
}

const GenZSchema = z.object({
  words: z.array(z.string().regex(/^[a-z]{2,}$/)).min(300),
});

function validateWordChain() {
  const dir = path.join(__dirname, "wordchain");
  const enablePath = path.join(dir, "enable1.txt");
  const alphaPath = path.join(dir, "words_alpha.txt");
  const genzPath = path.join(dir, "genz.json");
  const extrasPath = path.join(dir, "extras.json");

  if (!fs.existsSync(enablePath) || !fs.existsSync(alphaPath)) {
    throw new Error("Missing data/wordchain/enable1.txt or words_alpha.txt");
  }
  const genzRaw = JSON.parse(fs.readFileSync(genzPath, "utf8"));
  const parsed = GenZSchema.parse(genzRaw);
  const seen = new Set<string>();
  for (const w of parsed.words) {
    if (seen.has(w)) {
      throw new Error(`Duplicate word "${w}" in data/wordchain/genz.json`);
    }
    seen.add(w);
  }
  let extrasCount = 0;
  if (fs.existsSync(extrasPath)) {
    const extrasParsed = z
      .object({ words: z.array(z.string().regex(/^[a-z]{2,}$/)).min(1) })
      .parse(JSON.parse(fs.readFileSync(extrasPath, "utf8")));
    const extraSeen = new Set<string>();
    for (const w of extrasParsed.words) {
      if (extraSeen.has(w)) {
        throw new Error(`Duplicate word "${w}" in data/wordchain/extras.json`);
      }
      extraSeen.add(w);
    }
    extrasCount = extrasParsed.words.length;
  }
  console.log(
    `data/wordchain: OK (genz=${parsed.words.length}, extras=${extrasCount} + enable1 + words_alpha)`
  );
}

function validateTrivia() {
  const dir = path.join(__dirname, "trivia");
  const expectedSlugs = [
    "science",
    "history",
    "geography",
    "sports",
    "technology",
    "movies",
    "general-knowledge",
    "indian-history",
    "constitution-polity",
    "geography-of-india",
    "bollywood",
    "cricket-ipl",
    "festivals-culture",
    "food",
    "mythology",
    "isro-indian-science",
    "picture-quiz",
  ];
  const QuestionSchema = z.object({
    id: z.string().min(1),
    category: z.string().min(1),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    question: z.string().min(8),
    options: z.array(z.string().min(1)).length(4),
    answerIndex: z.number().int().min(0).max(3),
    explanation: z.string().min(4),
    region: z.enum(["world", "india"]),
    visual: z
      .object({
        kind: z.string().min(1),
        key: z.string().min(1),
      })
      .optional(),
  });
  const FileSchema = z.object({
    category: z.string().min(1),
    region: z.enum(["world", "india"]),
    questions: z.array(QuestionSchema).min(100),
  });

  const seenIds = new Set<string>();
  const seenQuestions = new Set<string>();
  let totalQuestions = 0;

  for (const slug of expectedSlugs) {
    const filePath = path.join(dir, `${slug}.json`);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing trivia category file: data/trivia/${slug}.json`);
    }
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const parsed = FileSchema.parse(raw);

    for (const q of parsed.questions) {
      if (seenIds.has(q.id)) {
        throw new Error(`Duplicate trivia question id: ${q.id}`);
      }
      seenIds.add(q.id);
      const normQ = q.question.trim().toLowerCase();
      if (seenQuestions.has(normQ)) {
        throw new Error(`Duplicate trivia question "${q.question}" in ${slug}.json`);
      }
      seenQuestions.add(normQ);

      const normOpts = q.options.map((o) => o.trim().toLowerCase());
      if (new Set(normOpts).size !== 4) {
        throw new Error(`Duplicate options in trivia question ${q.id}`);
      }
      totalQuestions++;
    }
  }
  console.log(
    `data/trivia: OK (${expectedSlugs.length} categories, ${totalQuestions} questions)`
  );
}

function validateLogos() {
  const file = path.join(__dirname, "logos", "brands.json");
  if (!fs.existsSync(file)) {
    throw new Error("Missing data/logos/brands.json");
  }
  const LogoSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    aliases: z.array(z.string()),
    category: z.enum([
      "Tech",
      "Food & Drink",
      "Fashion",
      "Automotive",
      "Entertainment",
      "Retail",
      "Finance",
      "Sports",
      "Social",
      "India",
    ]),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  });
  const DatasetSchema = z.object({
    brands: z.array(LogoSchema).min(200),
  });

  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const parsed = DatasetSchema.parse(raw);
  const validSlugs = new Set(Object.values(simpleIcons).map((icon) => icon.slug));
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();

  for (const b of parsed.brands) {
    if (!validSlugs.has(b.id)) {
      throw new Error(`Brand id "${b.id}" (${b.name}) does not exist in simple-icons package`);
    }
    if (seenIds.has(b.id)) {
      throw new Error(`Duplicate brand id: ${b.id}`);
    }
    seenIds.add(b.id);
    const normName = b.name.trim().toLowerCase();
    if (seenNames.has(normName)) {
      throw new Error(`Duplicate brand name: ${b.name}`);
    }
    seenNames.add(normName);
  }
  console.log(`data/logos/brands.json: OK (${parsed.brands.length} verified simple-icons brands)`);
}

function validateEmoji() {
  const file = path.join(__dirname, "emoji", "puzzles.json");
  if (!fs.existsSync(file)) {
    throw new Error("Missing data/emoji/puzzles.json");
  }
  const PuzzleSchema = z.object({
    id: z.string().min(1),
    emojis: z.string().min(1),
    answer: z.string().min(1),
    aliases: z.array(z.string()),
    category: z.enum([
      "Movies",
      "Bollywood",
      "Characters",
      "Phrases & Idioms",
      "Songs",
      "Objects",
      "Places",
      "Food",
    ]),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    hintText: z.string().min(2).optional(),
    explanation: z.string().min(4),
  });
  const DatasetSchema = z.object({
    puzzles: z.array(PuzzleSchema).min(300),
  });

  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const parsed = DatasetSchema.parse(raw);
  const seenIds = new Set<string>();
  const seenAnswers = new Set<string>();

  for (const p of parsed.puzzles) {
    if (seenIds.has(p.id)) {
      throw new Error(`Duplicate emoji puzzle id: ${p.id}`);
    }
    seenIds.add(p.id);
    const norm = p.answer.trim().toLowerCase();
    if (seenAnswers.has(norm)) {
      throw new Error(`Duplicate emoji puzzle answer: ${p.answer}`);
    }
    seenAnswers.add(norm);
  }
  console.log(`data/emoji/puzzles.json: OK (${parsed.puzzles.length} puzzles)`);
}

function validateFlags() {
  const file = path.join(__dirname, "flags", "countries.json");
  if (!fs.existsSync(file)) {
    throw new Error("Missing data/flags/countries.json");
  }
  const flagPkgDir = path.dirname(require.resolve("flag-icons/package.json"));
  const svgDir = path.join(flagPkgDir, "flags", "4x3");

  const CountrySchema = z.object({
    code: z.string().min(2),
    name: z.string().min(1),
    aliases: z.array(z.string()),
    continent: z.enum([
      "Asia",
      "Europe",
      "Africa",
      "North America",
      "South America",
      "Oceania",
    ]),
    tier: z.enum(["easy", "medium", "hard"]),
    lookalikeGroup: z.string().min(1).optional(),
  });
  const DatasetSchema = z.object({
    countries: z.array(CountrySchema).min(150),
  });

  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const parsed = DatasetSchema.parse(raw);
  const seenCodes = new Set<string>();
  const seenNames = new Set<string>();

  for (const c of parsed.countries) {
    if (!fs.existsSync(path.join(svgDir, `${c.code}.svg`))) {
      throw new Error(`Missing flag-icons 4x3 SVG for ${c.code} (${c.name})`);
    }
    if (seenCodes.has(c.code)) {
      throw new Error(`Duplicate flag code: ${c.code}`);
    }
    seenCodes.add(c.code);
    const norm = c.name.trim().toLowerCase();
    if (seenNames.has(norm)) {
      throw new Error(`Duplicate country name: ${c.name}`);
    }
    seenNames.add(norm);
  }
  console.log(`data/flags/countries.json: OK (${parsed.countries.length} verified 4x3 flags)`);
}

function validateGeo() {
  const dir = path.join(__dirname, "geo");
  const publicDir = path.resolve(__dirname, "..", "client", "public");

  const CluesSchema = z.object({
    countries: z
      .array(
        z.object({
          country: z.string().min(1),
          isoNumeric: z.string().min(1),
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
          continent: z.string().min(1),
          climate: z.string().min(1),
          populationRange: z.string().min(1),
          neighborCount: z.string().min(1),
          difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
          aliases: z.array(z.string()),
          clues: z.array(z.string().min(8)).length(5),
        })
      )
      .min(80),
  });

  const CapitalsSchema = z.object({
    countries: z
      .array(
        z.object({
          country: z.string().min(1),
          capital: z.string().min(1),
          continent: z.string().min(1),
          isoNumeric: z.string().min(1),
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
          difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
          aliases: z.array(z.string()),
          climate: z.string().min(1),
          populationRange: z.string().min(1),
          neighborCount: z.string().min(1),
        })
      )
      .min(190),
  });

  const LandmarksSchema = z.object({
    landmarks: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          aliases: z.array(z.string()),
          country: z.string().min(1),
          coordinates: z.object({
            lat: z.number().min(-90).max(90),
            lng: z.number().min(-180).max(180),
          }),
          continent: z.string().min(1),
          climate: z.string().min(1),
          populationRange: z.string().min(1),
          neighborCount: z.string().min(1),
          difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
          imageFile: z.string().startsWith("/landmarks/"),
          attribution: z.string().min(6),
        })
      )
      .min(80),
  });

  const LocationsSchema = z.object({
    locations: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          country: z.string().min(1),
          kind: z.string().min(1),
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
          difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
          continent: z.string().min(1),
          climate: z.string().min(1),
          populationRange: z.string().min(1),
          neighborCount: z.string().min(1),
        })
      )
      .min(120),
  });

  const clues = CluesSchema.parse(
    JSON.parse(fs.readFileSync(path.join(dir, "country_clues.json"), "utf8"))
  );
  const capitals = CapitalsSchema.parse(
    JSON.parse(fs.readFileSync(path.join(dir, "capitals.json"), "utf8"))
  );
  const landmarks = LandmarksSchema.parse(
    JSON.parse(fs.readFileSync(path.join(dir, "landmarks.json"), "utf8"))
  );
  const locations = LocationsSchema.parse(
    JSON.parse(fs.readFileSync(path.join(dir, "locations.json"), "utf8"))
  );

  for (const lm of landmarks.landmarks) {
    const imgPath = path.join(publicDir, lm.imageFile.replace(/^\//, ""));
    if (!fs.existsSync(imgPath) || fs.statSync(imgPath).size < 1000) {
      throw new Error(`Missing or empty landmark photo: ${lm.imageFile}`);
    }
  }

  const clueSet = new Set(clues.countries.map((c) => c.country.toLowerCase()));
  if (clueSet.size !== clues.countries.length) throw new Error("Duplicate country_clues country");
  const capSet = new Set(capitals.countries.map((c) => c.country.toLowerCase()));
  if (capSet.size !== capitals.countries.length) throw new Error("Duplicate capitals country");
  const locSet = new Set(locations.locations.map((l) => l.id));
  if (locSet.size !== locations.locations.length) throw new Error("Duplicate locations id");

  console.log(
    `data/geo: OK (clues=${clues.countries.length}, capitals=${capitals.countries.length}, landmarks=${landmarks.landmarks.length}, locations=${locations.locations.length})`
  );
}

function validateSpot() {
  const filePath = path.join(__dirname, "spot", "templates.json");
  const ShapeSchema = z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("circle"),
      cx: z.number(),
      cy: z.number(),
      r: z.number().positive(),
      role: z.enum(["primary", "secondary", "accent", "detail"]),
      strokeOnly: z.boolean().optional(),
      strokeWidth: z.number().optional(),
    }),
    z.object({
      kind: z.literal("ellipse"),
      cx: z.number(),
      cy: z.number(),
      rx: z.number().positive(),
      ry: z.number().positive(),
      role: z.enum(["primary", "secondary", "accent", "detail"]),
      strokeOnly: z.boolean().optional(),
      strokeWidth: z.number().optional(),
    }),
    z.object({
      kind: z.literal("rect"),
      x: z.number(),
      y: z.number(),
      w: z.number().positive(),
      h: z.number().positive(),
      rx: z.number().optional(),
      role: z.enum(["primary", "secondary", "accent", "detail"]),
      strokeOnly: z.boolean().optional(),
      strokeWidth: z.number().optional(),
    }),
    z.object({
      kind: z.literal("polygon"),
      points: z.string().min(3),
      role: z.enum(["primary", "secondary", "accent", "detail"]),
      strokeOnly: z.boolean().optional(),
      strokeWidth: z.number().optional(),
    }),
    z.object({
      kind: z.literal("path"),
      d: z.string().min(3),
      role: z.enum(["primary", "secondary", "accent", "detail"]),
      strokeOnly: z.boolean().optional(),
      strokeWidth: z.number().optional(),
    }),
    z.object({
      kind: z.literal("line"),
      x1: z.number(),
      y1: z.number(),
      x2: z.number(),
      y2: z.number(),
      role: z.enum(["primary", "secondary", "accent", "detail"]),
      strokeWidth: z.number().positive(),
    }),
  ]);

  const ObjectSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    similarGroup: z.string().min(1),
    zones: z.array(z.enum(["sky", "horizon", "ground", "indoor", "underwater", "space"])).min(1),
    defaultScale: z.number().min(0.6).max(1.8),
    radius: z.number().min(10).max(32),
    canFlip: z.boolean(),
    shapes: z.array(ShapeSchema).min(2),
  });

  const SceneSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    skyColor: z.string().min(4),
    groundColor: z.string().min(4),
    horizonY: z.number().min(0).max(480),
    palette: z.array(z.string().min(4)).min(4).max(6),
    zonesAllowed: z.array(z.enum(["sky", "horizon", "ground", "indoor", "underwater", "space"])).min(1),
    backdropPath: z.string().optional(),
    backdropColor: z.string().optional(),
    floorLines: z.boolean().optional(),
  });

  const FileSchema = z.object({
    objects: z.array(ObjectSchema).min(80),
    scenes: z.array(SceneSchema).min(8),
  });

  const data = FileSchema.parse(JSON.parse(fs.readFileSync(filePath, "utf8")));
  const objIds = new Set(data.objects.map((o) => o.id));
  if (objIds.size !== data.objects.length) {
    throw new Error("Duplicate object id in spot/templates.json");
  }
  const sceneIds = new Set(data.scenes.map((s) => s.id));
  if (sceneIds.size !== data.scenes.length) {
    throw new Error("Duplicate scene id in spot/templates.json");
  }

  for (const scene of data.scenes) {
    const eligible = data.objects.filter((o) =>
      o.zones.some((z) => scene.zonesAllowed.includes(z))
    );
    if (eligible.length < 22) {
      throw new Error(`Scene ${scene.id} only matches ${eligible.length} objects (need >= 22)`);
    }
  }

  console.log(`data/spot: OK (objects=${data.objects.length}, scenes=${data.scenes.length})`);

  const curatedPath = path.join(__dirname, "spot", "curated.json");
  const CuratedSchema = z.object({
    puzzles: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          width: z.number().positive(),
          height: z.number().positive(),
          imageA: z.string().min(1),
          imageB: z.string().min(1),
          differences: z
            .array(
              z.object({
                id: z.string().min(1),
                label: z.string().min(1),
                description: z.string().min(1),
                normX: z.number().min(0).max(1),
                normY: z.number().min(0).max(1),
                normRadius: z.number().positive().max(0.5),
              })
            )
            .min(5),
        })
      )
      .min(5),
  });

  const curated = CuratedSchema.parse(JSON.parse(fs.readFileSync(curatedPath, "utf8")));
  const publicRoot = path.resolve(__dirname, "..", "client", "public");
  for (const pz of curated.puzzles) {
    const fileA = path.join(publicRoot, pz.imageA.replace(/^\//, ""));
    const fileB = path.join(publicRoot, pz.imageB.replace(/^\//, ""));
    if (!fs.existsSync(fileA) || !fs.existsSync(fileB)) {
      throw new Error(`Missing curated spot image pair for ${pz.id}`);
    }
  }
  console.log(`data/spot/curated: OK (puzzles=${curated.puzzles.length})`);

  const galleryPath = path.join(__dirname, "spot", "gallery.json");
  const GallerySchema = z.object({
    puzzles: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          difficulty: z.enum(["easy", "medium", "hard"]),
          width: z.number().positive(),
          height: z.number().positive(),
          imageA: z.string().min(1),
          imageB: z.string().min(1),
          attribution: z.string().min(1),
          differences: z
            .array(
              z.object({
                id: z.string().min(1),
                label: z.string().min(1),
                description: z.string().min(1),
                normX: z.number().min(0).max(1),
                normY: z.number().min(0).max(1),
                normRadius: z.number().positive().max(0.5),
              })
            )
            .min(4),
        })
      )
      .min(40),
  });

  const gallery = GallerySchema.parse(JSON.parse(fs.readFileSync(galleryPath, "utf8")));
  for (const pz of gallery.puzzles) {
    const fileA = path.join(publicRoot, pz.imageA.replace(/^\//, ""));
    const fileB = path.join(publicRoot, pz.imageB.replace(/^\//, ""));
    if (!fs.existsSync(fileA) || fs.statSync(fileA).size < 1000) {
      throw new Error(`Missing or empty gallery imageA for ${pz.id}`);
    }
    if (!fs.existsSync(fileB) || fs.statSync(fileB).size < 1000) {
      throw new Error(`Missing or empty gallery imageB for ${pz.id}`);
    }
  }
  console.log(`data/spot/gallery: OK (puzzles=${gallery.puzzles.length})`);
}

function validateHigherLower() {
  const dir = path.join(__dirname, "higherlower");
  const manifestPath = path.join(dir, "sets.json");
  const ManifestSchema = z.object({
    sets: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          unit: z.string().min(1),
          count: z.number().int().min(60),
        })
      )
      .min(12),
  });

  const ItemSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    value: z.number().finite(),
    unit: z.string().min(1),
    year: z.string().min(1),
    source: z.string().min(1),
    description: z.string().optional(),
    imageUrl: z.string().min(1).optional(),
  });

  const SetFileSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    unit: z.string().min(1),
    items: z.array(ItemSchema).min(60),
  });

  const manifest = ManifestSchema.parse(JSON.parse(fs.readFileSync(manifestPath, "utf8")));
  const publicRoot = path.resolve(__dirname, "..", "client", "public");
  let totalItems = 0;
  let totalPhotos = 0;

  for (const s of manifest.sets) {
    const filePath = path.join(dir, `${s.id}.json`);
    const parsed = SetFileSchema.parse(JSON.parse(fs.readFileSync(filePath, "utf8")));
    const ids = new Set(parsed.items.map((x) => x.id));
    if (ids.size !== parsed.items.length) {
      throw new Error(`Duplicate item id in higherlower/${s.id}.json`);
    }
    const vals = new Set(parsed.items.map((x) => x.value));
    if (vals.size !== parsed.items.length) {
      throw new Error(`Duplicate item value in higherlower/${s.id}.json`);
    }
    for (const item of parsed.items) {
      if (item.imageUrl) {
        const imgPath = path.join(publicRoot, item.imageUrl.replace(/^\//, ""));
        if (!fs.existsSync(imgPath) || fs.statSync(imgPath).size < 1000) {
          throw new Error(`Missing or empty HL photo: ${item.imageUrl}`);
        }
        totalPhotos++;
      }
    }
    totalItems += parsed.items.length;
  }

  console.log(
    `data/higherlower: OK (${manifest.sets.length} sets, ${totalItems} items, ${totalPhotos} local photos)`
  );
}

validateAbout();
validateImposter();
validateWordChain();
validateTrivia();
validateLogos();
validateEmoji();
validateFlags();
validateGeo();
validateSpot();
validateHigherLower();
console.log("All present datasets validated successfully.");
