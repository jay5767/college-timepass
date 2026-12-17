import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AboutInfo } from "@ctp/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveRepoRoot(): string {
  // Works from server/src/data or server/dist/data
  const candidates = [
    path.resolve(__dirname, "../../.."),
    path.resolve(__dirname, "../../../.."),
    process.cwd(),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "data"))) {
      return dir;
    }
  }
  return process.cwd();
}

export const REPO_ROOT = resolveRepoRoot();
export const DATA_DIR = path.join(REPO_ROOT, "data");

export function loadJsonData<T>(relativePath: string): T {
  const fullPath = path.join(DATA_DIR, relativePath);
  const raw = fs.readFileSync(fullPath, "utf8");
  return JSON.parse(raw) as T;
}

export function loadAboutInfo(): AboutInfo {
  try {
    return loadJsonData<AboutInfo>("about.json");
  } catch {
    return {
      name: "Ashutosh Pandey",
      tagline: "",
      bio: "",
      photo: "/about/ashutosh.jpg",
      github: "",
      linkedin: "",
      email: "",
    };
  }
}
