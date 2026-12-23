import { z } from "zod";

export type BlockMaterial = "wood" | "brick" | "concrete" | "stone" | "steel" | "glass";

export type BlockAssetId =
  | "wood_crate_braced"
  | "wood_plank_vertical"
  | "wood_beam_long"
  | "wood_frame_post"
  | "wood_truss"
  | "brick_wall_large"
  | "brick_small"
  | "concrete_slab"
  | "concrete_slab_cracked"
  | "concrete_block_window"
  | "concrete_cinder_block"
  | "stone_wall"
  | "stone_ramp_wedge"
  | "stone_arch"
  | "stone_column"
  | "steel_base_plate"
  | "steel_frame_narrow"
  | "steel_frame_braced"
  | "steel_plate_riveted"
  | "steel_corrugated_sheet"
  | "glass_pane_large"
  | "glass_pane_small";

export type DecoType = "lantern" | "flag" | "crate" | "barrel";
export type WeaponId = "basic" | "heavy" | "triple" | "blaster" | "bouncer" | "disruptor";
export type TurnMode = "simultaneous" | "alternating";
export type InventoryScale = "scarce" | "standard" | "generous";
export type MovementMode = "both" | "build_only" | "off";

export const towerSiegeSettingsSchema = z.object({
  buildDurationSec: z.coerce.number().min(30).max(300).default(90),
  combatDurationSec: z.coerce.number().min(60).max(300).default(120),
  turnMode: z.enum(["simultaneous", "alternating"]).default("simultaneous"),
  inventoryScale: z.enum(["scarce", "standard", "generous"]).default("standard"),
  movementMode: z.enum(["both", "build_only", "off"]).default("both"),
});

export type TowerSiegeSettings = z.infer<typeof towerSiegeSettingsSchema>;

export const DEFAULT_TOWER_SIEGE_SETTINGS: TowerSiegeSettings = {
  buildDurationSec: 90,
  combatDurationSec: 120,
  turnMode: "simultaneous",
  inventoryScale: "standard",
  movementMode: "both",
};

export const WORLD = {
  width: 1600,
  height: 760,
  groundY: 680,
  gridSize: 32,
  charW: 48,
  charH: 104,
  charRadius: 24,
  charMaxHp: 100,
  p1CharX: 200,
  p2CharX: 1400,
  charY: 680 - 52,
  p1Zone: { minX: 64, maxX: 640, minY: 140, maxY: 680 },
  p2Zone: { minX: 960, maxX: 1536, minY: 140, maxY: 680 },
} as const;

export interface BlockAssetConfig {
  id: BlockAssetId;
  label: string;
  material: BlockMaterial;
  hp: number;
  weight: number;
  w: number;
  h: number;
  structural: boolean;
  decorative?: boolean;
  shape?: "rect" | "wedge";
  baseCount: number;
  friction: number;
  restitution: number;
  spreadFactor: number;
}

export const BLOCK_ASSETS: Record<BlockAssetId, BlockAssetConfig> = {
  wood_crate_braced: {
    id: "wood_crate_braced",
    label: "Wood Crate",
    material: "wood",
    hp: 60,
    weight: 2,
    w: 48,
    h: 48,
    structural: true,
    baseCount: 6,
    friction: 0.72,
    restitution: 0.12,
    spreadFactor: 0.24,
  },
  wood_plank_vertical: {
    id: "wood_plank_vertical",
    label: "Wood Plank",
    material: "wood",
    hp: 40,
    weight: 1,
    w: 24,
    h: 64,
    structural: true,
    baseCount: 8,
    friction: 0.7,
    restitution: 0.14,
    spreadFactor: 0.24,
  },
  wood_beam_long: {
    id: "wood_beam_long",
    label: "Wood Beam",
    material: "wood",
    hp: 50,
    weight: 2,
    w: 96,
    h: 24,
    structural: true,
    baseCount: 6,
    friction: 0.72,
    restitution: 0.12,
    spreadFactor: 0.24,
  },
  wood_frame_post: {
    id: "wood_frame_post",
    label: "Wood Frame",
    material: "wood",
    hp: 45,
    weight: 1,
    w: 32,
    h: 80,
    structural: true,
    baseCount: 6,
    friction: 0.75,
    restitution: 0.1,
    spreadFactor: 0.22,
  },
  wood_truss: {
    id: "wood_truss",
    label: "Wood Truss",
    material: "wood",
    hp: 45,
    weight: 1,
    w: 96,
    h: 32,
    structural: true,
    baseCount: 5,
    friction: 0.75,
    restitution: 0.1,
    spreadFactor: 0.22,
  },
  brick_wall_large: {
    id: "brick_wall_large",
    label: "Brick Wall",
    material: "brick",
    hp: 120,
    weight: 4,
    w: 64,
    h: 48,
    structural: true,
    baseCount: 6,
    friction: 0.84,
    restitution: 0.06,
    spreadFactor: 0.22,
  },
  brick_small: {
    id: "brick_small",
    label: "Small Brick",
    material: "brick",
    hp: 100,
    weight: 3,
    w: 32,
    h: 32,
    structural: true,
    baseCount: 8,
    friction: 0.84,
    restitution: 0.06,
    spreadFactor: 0.22,
  },
  concrete_slab: {
    id: "concrete_slab",
    label: "Concrete Slab",
    material: "concrete",
    hp: 200,
    weight: 6,
    w: 80,
    h: 32,
    structural: true,
    baseCount: 5,
    friction: 0.88,
    restitution: 0.04,
    spreadFactor: 0.2,
  },
  concrete_slab_cracked: {
    id: "concrete_slab_cracked",
    label: "Cracked Slab",
    material: "concrete",
    hp: 180,
    weight: 6,
    w: 80,
    h: 32,
    structural: true,
    baseCount: 4,
    friction: 0.88,
    restitution: 0.04,
    spreadFactor: 0.2,
  },
  concrete_block_window: {
    id: "concrete_block_window",
    label: "Window Block",
    material: "concrete",
    hp: 150,
    weight: 4,
    w: 48,
    h: 48,
    structural: false,
    decorative: true,
    baseCount: 4,
    friction: 0.86,
    restitution: 0.05,
    spreadFactor: 0.18,
  },
  concrete_cinder_block: {
    id: "concrete_cinder_block",
    label: "Cinder Block",
    material: "concrete",
    hp: 140,
    weight: 4,
    w: 48,
    h: 32,
    structural: true,
    baseCount: 6,
    friction: 0.86,
    restitution: 0.05,
    spreadFactor: 0.2,
  },
  stone_wall: {
    id: "stone_wall",
    label: "Stone Wall",
    material: "stone",
    hp: 220,
    weight: 6,
    w: 64,
    h: 48,
    structural: true,
    baseCount: 5,
    friction: 0.88,
    restitution: 0.05,
    spreadFactor: 0.2,
  },
  stone_ramp_wedge: {
    id: "stone_ramp_wedge",
    label: "Stone Wedge",
    material: "stone",
    hp: 200,
    weight: 5,
    w: 48,
    h: 48,
    structural: true,
    shape: "wedge",
    baseCount: 4,
    friction: 0.78,
    restitution: 0.14,
    spreadFactor: 0.18,
  },
  stone_arch: {
    id: "stone_arch",
    label: "Stone Arch",
    material: "stone",
    hp: 180,
    weight: 5,
    w: 64,
    h: 48,
    structural: false,
    decorative: true,
    baseCount: 3,
    friction: 0.85,
    restitution: 0.05,
    spreadFactor: 0.16,
  },
  stone_column: {
    id: "stone_column",
    label: "Stone Column",
    material: "stone",
    hp: 200,
    weight: 5,
    w: 32,
    h: 80,
    structural: false,
    decorative: true,
    baseCount: 4,
    friction: 0.85,
    restitution: 0.05,
    spreadFactor: 0.16,
  },
  steel_base_plate: {
    id: "steel_base_plate",
    label: "Steel Base",
    material: "steel",
    hp: 400,
    weight: 8,
    w: 96,
    h: 24,
    structural: true,
    baseCount: 3,
    friction: 0.65,
    restitution: 0.12,
    spreadFactor: 0.14,
  },
  steel_frame_narrow: {
    id: "steel_frame_narrow",
    label: "Steel Frame",
    material: "steel",
    hp: 300,
    weight: 5,
    w: 32,
    h: 80,
    structural: true,
    baseCount: 4,
    friction: 0.65,
    restitution: 0.14,
    spreadFactor: 0.14,
  },
  steel_frame_braced: {
    id: "steel_frame_braced",
    label: "Braced Steel",
    material: "steel",
    hp: 350,
    weight: 5,
    w: 48,
    h: 64,
    structural: true,
    baseCount: 3,
    friction: 0.65,
    restitution: 0.14,
    spreadFactor: 0.14,
  },
  steel_plate_riveted: {
    id: "steel_plate_riveted",
    label: "Riveted Plate",
    material: "steel",
    hp: 450,
    weight: 7,
    w: 64,
    h: 48,
    structural: true,
    baseCount: 3,
    friction: 0.65,
    restitution: 0.14,
    spreadFactor: 0.14,
  },
  steel_corrugated_sheet: {
    id: "steel_corrugated_sheet",
    label: "Steel Sheet",
    material: "steel",
    hp: 320,
    weight: 5,
    w: 64,
    h: 32,
    structural: true,
    baseCount: 4,
    friction: 0.65,
    restitution: 0.14,
    spreadFactor: 0.14,
  },
  glass_pane_large: {
    id: "glass_pane_large",
    label: "Large Glass",
    material: "glass",
    hp: 15,
    weight: 1,
    w: 32,
    h: 64,
    structural: false,
    baseCount: 4,
    friction: 0.35,
    restitution: 0.22,
    spreadFactor: 0.1,
  },
  glass_pane_small: {
    id: "glass_pane_small",
    label: "Small Glass",
    material: "glass",
    hp: 10,
    weight: 1,
    w: 32,
    h: 32,
    structural: false,
    baseCount: 5,
    friction: 0.35,
    restitution: 0.22,
    spreadFactor: 0.1,
  },
};

export const BLOCK_ASSET_IDS = Object.keys(BLOCK_ASSETS) as BlockAssetId[];

export const DECO_ITEMS: Record<DecoType, { id: DecoType; label: string; width: number; height: number; baseCount: number }> = {
  lantern: { id: "lantern", label: "Lantern", width: 24, height: 32, baseCount: 3 },
  flag: { id: "flag", label: "Banner", width: 28, height: 48, baseCount: 3 },
  crate: { id: "crate", label: "Crate", width: 32, height: 32, baseCount: 3 },
  barrel: { id: "barrel", label: "Barrel", width: 30, height: 38, baseCount: 3 },
};

export interface WeaponConfig {
  id: WeaponId;
  label: string;
  speed: number;
  radius: number;
  mass: number;
  damage: number;
  charDamage: number;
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
  basic: { id: "basic", label: "Basic", speed: 22, radius: 9, mass: 3.5, damage: 42, charDamage: 15, blastRadius: 68, knockback: 0.032, cooldownMs: 1150, projectiles: 1, spreadRad: 0, gravityScale: 1, bounces: 0, pierce: 0, disruptMs: 0 },
  heavy: { id: "heavy", label: "Cannon", speed: 17.5, radius: 14, mass: 8.5, damage: 88, charDamage: 40, blastRadius: 125, knockback: 0.085, cooldownMs: 2500, projectiles: 1, spreadRad: 0, gravityScale: 1.15, bounces: 0, pierce: 0, disruptMs: 0 },
  triple: { id: "triple", label: "Triple", speed: 21, radius: 7, mass: 2.2, damage: 24, charDamage: 10, blastRadius: 52, knockback: 0.022, cooldownMs: 1850, projectiles: 3, spreadRad: 0.14, gravityScale: 1, bounces: 0, pierce: 0, disruptMs: 0 },
  blaster: { id: "blaster", label: "Blaster", speed: 31, radius: 8, mass: 1.8, damage: 52, charDamage: 20, blastRadius: 42, knockback: 0.012, cooldownMs: 2050, projectiles: 1, spreadRad: 0, gravityScale: 0.18, bounces: 0, pierce: 2, disruptMs: 0 },
  bouncer: { id: "bouncer", label: "Bouncer", speed: 21, radius: 9, mass: 3.0, damage: 46, charDamage: 12, blastRadius: 74, knockback: 0.036, cooldownMs: 1750, projectiles: 1, spreadRad: 0, gravityScale: 0.95, bounces: 3, pierce: 0, disruptMs: 0 },
  disruptor: { id: "disruptor", label: "Disruptor", speed: 23, radius: 10, mass: 2.5, damage: 22, charDamage: 5, blastRadius: 115, knockback: 0.028, cooldownMs: 2150, projectiles: 1, spreadRad: 0, gravityScale: 0.7, bounces: 0, pierce: 0, disruptMs: 5500 },
};

export const WEAPON_LIST: WeaponId[] = ["basic", "heavy", "triple", "blaster", "bouncer", "disruptor"];

export function buildInventory(scale: InventoryScale): Record<BlockAssetId, number> {
  const mult = scale === "scarce" ? 0.7 : scale === "generous" ? 1.5 : 1;
  const inv = {} as Record<BlockAssetId, number>;
  for (const id of BLOCK_ASSET_IDS) {
    inv[id] = Math.max(1, Math.round(BLOCK_ASSETS[id].baseCount * mult));
  }
  return inv;
}
