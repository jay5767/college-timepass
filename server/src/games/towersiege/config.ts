import { z } from "zod";

export type BlockMaterial = "wood" | "stone" | "concrete" | "brick" | "steel" | "glass";
export type DecoType = "lantern" | "flag" | "crate" | "barrel";
export type WeaponId = "basic" | "heavy" | "triple" | "blaster" | "bouncer" | "disruptor";
export type TurnMode = "simultaneous" | "alternating";
export type InventoryScale = "scarce" | "standard" | "generous";

export const towerSiegeSettingsSchema = z.object({
  buildDurationSec: z.coerce.number().min(30).max(300).default(90),
  combatDurationSec: z.coerce.number().min(60).max(300).default(120),
  turnMode: z.enum(["simultaneous", "alternating"]).default("simultaneous"),
  inventoryScale: z.enum(["scarce", "standard", "generous"]).default("standard"),
});

export type TowerSiegeSettings = z.infer<typeof towerSiegeSettingsSchema>;

export const DEFAULT_TOWER_SIEGE_SETTINGS: TowerSiegeSettings = {
  buildDurationSec: 90,
  combatDurationSec: 120,
  turnMode: "simultaneous",
  inventoryScale: "standard",
};

export const WORLD = {
  width: 1600,
  height: 760,
  groundY: 680,
  gridSize: 40,
  charRadius: 24,
  charMaxHp: 100,
  p1CharX: 200,
  p2CharX: 1400,
  charY: 680 - 28,
  p1Zone: { minX: 80, maxX: 640, minY: 160, maxY: 680 },
  p2Zone: { minX: 960, maxX: 1520, minY: 160, maxY: 680 },
} as const;

export interface MaterialConfig {
  id: BlockMaterial;
  label: string;
  hp: number;
  density: number;
  friction: number;
  restitution: number;
  width: number;
  height: number;
  baseCount: number;
  spreadFactor: number;
}

export const MATERIALS: Record<BlockMaterial, MaterialConfig> = {
  wood: {
    id: "wood",
    label: "Wood",
    hp: 65,
    density: 0.0014,
    friction: 0.72,
    restitution: 0.12,
    width: 80,
    height: 40,
    baseCount: 10,
    spreadFactor: 0.25,
  },
  stone: {
    id: "stone",
    label: "Stone",
    hp: 150,
    density: 0.0042,
    friction: 0.85,
    restitution: 0.05,
    width: 80,
    height: 40,
    baseCount: 6,
    spreadFactor: 0.2,
  },
  concrete: {
    id: "concrete",
    label: "Concrete",
    hp: 180,
    density: 0.0048,
    friction: 0.88,
    restitution: 0.04,
    width: 40,
    height: 80,
    baseCount: 6,
    spreadFactor: 0.2,
  },
  brick: {
    id: "brick",
    label: "Brick",
    hp: 115,
    density: 0.0031,
    friction: 0.82,
    restitution: 0.08,
    width: 80,
    height: 40,
    baseCount: 8,
    spreadFactor: 0.22,
  },
  steel: {
    id: "steel",
    label: "Steel",
    hp: 280,
    density: 0.0065,
    friction: 0.65,
    restitution: 0.15,
    width: 80,
    height: 40,
    baseCount: 4,
    spreadFactor: 0.15,
  },
  glass: {
    id: "glass",
    label: "Glass",
    hp: 18,
    density: 0.0011,
    friction: 0.4,
    restitution: 0.2,
    width: 40,
    height: 80,
    baseCount: 5,
    spreadFactor: 0.1,
  },
};

export const MATERIAL_LIST: BlockMaterial[] = ["wood", "stone", "concrete", "brick", "steel", "glass"];

export const DECO_ITEMS: Record<DecoType, { id: DecoType; label: string; width: number; height: number; baseCount: number }> = {
  lantern: { id: "lantern", label: "Lantern", width: 28, height: 34, baseCount: 3 },
  flag: { id: "flag", label: "Banner", width: 32, height: 52, baseCount: 3 },
  crate: { id: "crate", label: "Crate", width: 36, height: 36, baseCount: 3 },
  barrel: { id: "barrel", label: "Barrel", width: 34, height: 42, baseCount: 3 },
};

export interface WeaponConfig {
  id: WeaponId;
  label: string;
  speed: number;
  radius: number;
  mass: number;
  damage: number;
  blastRadius: number;
  knockback: number;
  cooldownMs: number;
  projectiles: number;
  spreadRad: number;
  gravityScale: number;
  bounces: number;
  pierce: number;
  disruptMs: number;
}

export const WEAPONS: Record<WeaponId, WeaponConfig> = {
  basic: {
    id: "basic",
    label: "Basic",
    speed: 22,
    radius: 10,
    mass: 3.5,
    damage: 42,
    blastRadius: 68,
    knockback: 0.032,
    cooldownMs: 1200,
    projectiles: 1,
    spreadRad: 0,
    gravityScale: 1,
    bounces: 0,
    pierce: 0,
    disruptMs: 0,
  },
  heavy: {
    id: "heavy",
    label: "Cannon",
    speed: 17.5,
    radius: 15,
    mass: 8.5,
    damage: 88,
    blastRadius: 125,
    knockback: 0.085,
    cooldownMs: 2600,
    projectiles: 1,
    spreadRad: 0,
    gravityScale: 1.15,
    bounces: 0,
    pierce: 0,
    disruptMs: 0,
  },
  triple: {
    id: "triple",
    label: "Triple",
    speed: 21,
    radius: 8,
    mass: 2.2,
    damage: 24,
    blastRadius: 52,
    knockback: 0.022,
    cooldownMs: 1900,
    projectiles: 3,
    spreadRad: 0.14,
    gravityScale: 1,
    bounces: 0,
    pierce: 0,
    disruptMs: 0,
  },
  blaster: {
    id: "blaster",
    label: "Blaster",
    speed: 31,
    radius: 8,
    mass: 1.8,
    damage: 52,
    blastRadius: 42,
    knockback: 0.012,
    cooldownMs: 2100,
    projectiles: 1,
    spreadRad: 0,
    gravityScale: 0.18,
    bounces: 0,
    pierce: 2,
    disruptMs: 0,
  },
  bouncer: {
    id: "bouncer",
    label: "Bouncer",
    speed: 21,
    radius: 10,
    mass: 3.0,
    damage: 46,
    blastRadius: 74,
    knockback: 0.036,
    cooldownMs: 1800,
    projectiles: 1,
    spreadRad: 0,
    gravityScale: 0.95,
    bounces: 3,
    pierce: 0,
    disruptMs: 0,
  },
  disruptor: {
    id: "disruptor",
    label: "Disruptor",
    speed: 23,
    radius: 11,
    mass: 2.5,
    damage: 22,
    blastRadius: 115,
    knockback: 0.028,
    cooldownMs: 2200,
    projectiles: 1,
    spreadRad: 0,
    gravityScale: 0.7,
    bounces: 0,
    pierce: 0,
    disruptMs: 5500,
  },
};

export const WEAPON_LIST: WeaponId[] = ["basic", "heavy", "triple", "blaster", "bouncer", "disruptor"];

export function buildInventory(scale: InventoryScale): Record<BlockMaterial, number> {
  const mult = scale === "scarce" ? 0.7 : scale === "generous" ? 1.5 : 1;
  return {
    wood: Math.max(2, Math.round(MATERIALS.wood.baseCount * mult)),
    stone: Math.max(2, Math.round(MATERIALS.stone.baseCount * mult)),
    concrete: Math.max(2, Math.round(MATERIALS.concrete.baseCount * mult)),
    brick: Math.max(2, Math.round(MATERIALS.brick.baseCount * mult)),
    steel: Math.max(1, Math.round(MATERIALS.steel.baseCount * mult)),
    glass: Math.max(2, Math.round(MATERIALS.glass.baseCount * mult)),
  };
}
