import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import {
  AGAR_COLORS,
  clamp,
  ejectPlayerMass,
  spawnPlayerCell,
  spawnRandomFood,
  spawnVirus,
  splitPlayerCells,
  stepArenaPhysics,
  totalPlayerMass,
} from "./physics.js";
import type {
  AgarGameState,
  AgarLeaderboardRow,
  AgarPlayerState,
  AgarSettings,
  AgarSkin,
} from "./types.js";

const SKINS: AgarSkin[] = ["solid", "ring", "target", "stripes", "spiral", "grid"];
const BOT_NAMES = [
  "Nebula",
  "Vortex",
  "Pixel",
  "Orbit",
  "Apex",
  "Mochi",
  "Blaze",
  "Echo",
];

export const agarSettingsSchema = z.object({
  mode: z.enum(["timed", "survival"]),
  durationSec: z.coerce.number().int().min(60).max(300),
  arenaSize: z.coerce.number().int().min(1600).max(3600),
  maxCells: z.coerce.number().int().min(2).max(16),
  eatRatio: z.coerce.number().min(1.1).max(1.5),
  virusesEnabled: z.boolean(),
  botCount: z.coerce.number().int().min(0).max(8),
  speedConstant: z.coerce.number().min(500).max(1000),
});

const DEFAULT_AGAR_SETTINGS: AgarSettings = {
  mode: "timed",
  durationSec: 180,
  arenaSize: 2400,
  maxCells: 4,
  eatRatio: 1.25,
  virusesEnabled: true,
  botCount: 4,
  speedConstant: 720,
};

export const AGAR_META: GameMeta = {
  id: "agar-arena",
  name: "Agar Arena",
  description: "Eat pellets, split, dodge spiky viruses, and rule the cell leaderboard.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Guide your cell around the arena with your cursor, eat pellets and smaller players, split with Space, and eject mass with W.",
    steps: [
      "Steer smoothly toward your cursor (or touch joystick on mobile). Radius scales via r = √(m / π) and speed slows via K / r^0.4 as you grow.",
      "Press Space (or Split) to split cells ≥ 36 mass in half with a forward boost (up to max cells). Cells auto-merge back after cooldown.",
      "Press W (or Eject) to shoot mass forward — feed spiky green viruses 5 times to fire a new virus, and avoid hitting viruses once oversized!",
    ],
  },
  defaultSettings: { ...DEFAULT_AGAR_SETTINGS },
  settingsSchema: [
    {
      key: "mode",
      label: "Mode",
      type: "select",
      options: [
        { value: "timed", label: "Timed Score Blitz (Respawn On)" },
        { value: "survival", label: "Last Cell Standing (Elimination)" },
      ],
    },
    {
      key: "durationSec",
      label: "Match Duration",
      type: "number",
      min: 60,
      max: 300,
      step: 30,
      unit: "s",
    },
    {
      key: "arenaSize",
      label: "Arena Size",
      type: "select",
      options: [
        { value: "1800", label: "Compact (1800×1800)" },
        { value: "2400", label: "Standard (2400×2400)" },
        { value: "3200", label: "Mega (3200×3200)" },
      ],
    },
    {
      key: "maxCells",
      label: "Max Split Cells",
      type: "select",
      options: [
        { value: "4", label: "4 cells (Classic v1)" },
        { value: "8", label: "8 cells" },
        { value: "16", label: "16 cells (Pro)" },
      ],
    },
    {
      key: "eatRatio",
      label: "Eat Mass Advantage",
      type: "select",
      options: [
        { value: "1.15", label: "Aggressive (1.15×)" },
        { value: "1.25", label: "Standard (1.25×)" },
        { value: "1.35", label: "Strict (1.35×)" },
      ],
    },
    {
      key: "speedConstant",
      label: "Speed Tuning",
      type: "select",
      options: [
        { value: "600", label: "Tactical Slow" },
        { value: "720", label: "Balanced" },
        { value: "860", label: "Turbo" },
      ],
    },
    {
      key: "botCount",
      label: "Arena AI Bots",
      type: "number",
      min: 0,
      max: 8,
      step: 1,
    },
    {
      key: "virusesEnabled",
      label: "Spiky Viruses",
      type: "boolean",
    },
  ],
};

function computeScore(p: AgarPlayerState): number {
  const current = Math.round(totalPlayerMass(p));
  return Math.max(p.peakMass, current) + p.kills * 40 + Math.round(current * 0.25);
}

function buildLeaderboard(state: AgarGameState): AgarLeaderboardRow[] {
  const rows = Object.values(state.players)
    .map((p) => ({
      playerId: p.playerId,
      nickname: p.nickname,
      mass: Math.round(totalPlayerMass(p)),
      peakMass: p.peakMass,
      kills: p.kills,
      alive: p.alive,
      isBot: p.isBot,
      color: p.color,
      rank: 1,
    }))
    .sort((a, b) => {
      if (a.alive !== b.alive && state.settings.mode === "survival") {
        return a.alive ? -1 : 1;
      }
      return b.mass - a.mass || b.peakMass - a.peakMass || b.kills - a.kills;
    });

  rows.forEach((row, idx) => {
    row.rank = idx + 1;
  });
  return rows;
}

function buildResults(state: AgarGameState): GameResultSummary {
  const humans = state.playerOrder
    .map((id) => state.players[id])
    .filter((p): p is AgarPlayerState => Boolean(p && !p.isBot));

  const sorted = [...humans].sort((a, b) => {
    if (state.settings.mode === "survival" && a.alive !== b.alive) {
      return a.alive ? -1 : 1;
    }
    return computeScore(b) - computeScore(a) || b.peakMass - a.peakMass;
  });

  const rankings: GameRankingEntry[] = [];
  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]!;
    const score = computeScore(p);
    if (i > 0 && score < computeScore(sorted[i - 1]!)) {
      rank = i + 1;
    }
    rankings.push({
      playerId: p.playerId,
      nickname: p.nickname,
      score,
      rank,
      isWinner: rank === 1,
      stats: `Peak ${p.peakMass} mass • ${p.kills} eat${p.kills === 1 ? "" : "s"} • ${p.pelletsEaten} pellets`,
    });
  }

  const awards: AwardEntry[] = [];
  const topPeak = [...humans].sort((a, b) => b.peakMass - a.peakMass)[0];
  if (topPeak) {
    awards.push({
      title: "Titan Mass",
      playerId: topPeak.playerId,
      playerName: topPeak.nickname,
      detail: `${topPeak.peakMass} peak cell mass`,
    });
  }
  const topHunter = [...humans].sort((a, b) => b.kills - a.kills)[0];
  if (topHunter && topHunter.kills > 0) {
    awards.push({
      title: "Apex Predator",
      playerId: topHunter.playerId,
      playerName: topHunter.nickname,
      detail: `${topHunter.kills} cell${topHunter.kills === 1 ? "" : "s"} absorbed`,
    });
  }
  const topGrazer = [...humans].sort((a, b) => b.pelletsEaten - a.pelletsEaten)[0];
  if (topGrazer && topGrazer.pelletsEaten > 0) {
    awards.push({
      title: "Pellet Vacuum",
      playerId: topGrazer.playerId,
      playerName: topGrazer.nickname,
      detail: `${topGrazer.pelletsEaten} pellets collected`,
    });
  }

  return {
    gameId: AGAR_META.id,
    rankings,
    awards,
    summaryNote: `${state.settings.mode === "survival" ? "Last Cell Standing" : "Timed Blitz"} • ${state.settings.arenaSize}×${state.settings.arenaSize} Arena`,
  };
}

const TargetSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

const SkinSchema = z.object({
  skin: z.enum(["solid", "ring", "target", "stripes", "spiral", "grid"]).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const agarServerModule: ServerGameModule<AgarGameState, AgarSettings> = {
  meta: AGAR_META,
  settingsSchema: agarSettingsSchema,
  defaultSettings: DEFAULT_AGAR_SETTINGS,
  tickIntervalMs: 50,

  initGame(players: RoomPlayer[], settings: AgarSettings, now: number): AgarGameState {
    const host = players.find((p) => p.isHost) ?? players[0]!;
    const playerStates: Record<string, AgarPlayerState> = {};
    const playerOrder: string[] = [];

    const state: AgarGameState = {
      settings,
      hostId: host.id,
      startedAt: now,
      endsAt: now + settings.durationSec * 1000,
      lastTickAt: now,
      nextEntityId: 1,
      players: playerStates,
      playerOrder,
      foods: [],
      ejects: [],
      viruses: [],
      recentEvents: [],
    };

    const foodTargetCount = Math.round((settings.arenaSize / 2400) * 220);
    for (let i = 0; i < foodTargetCount; i++) {
      state.foods.push(spawnRandomFood(state));
    }

    if (settings.virusesEnabled) {
      const virusCount = Math.max(4, Math.round((settings.arenaSize / 2400) * 10));
      for (let i = 0; i < virusCount; i++) {
        state.viruses.push(spawnVirus(state));
      }
    }

    let idx = 0;
    for (const p of players) {
      if (p.spectator) continue;
      playerOrder.push(p.id);
      const color = AGAR_COLORS[idx % AGAR_COLORS.length]!;
      const skin = SKINS[idx % SKINS.length]!;
      idx++;
      const entry: AgarPlayerState = {
        playerId: p.id,
        nickname: p.nickname,
        isBot: false,
        color,
        skin,
        alive: false,
        eliminated: false,
        respawnAt: null,
        targetX: settings.arenaSize / 2,
        targetY: settings.arenaSize / 2,
        cells: [],
        peakMass: 20,
        kills: 0,
        pelletsEaten: 0,
        connected: p.connected,
      };
      spawnPlayerCell(state, entry, now);
      playerStates[p.id] = entry;
    }

    for (let b = 0; b < settings.botCount; b++) {
      const botId = `bot_${b + 1}`;
      playerOrder.push(botId);
      const color = AGAR_COLORS[(idx + b) % AGAR_COLORS.length]!;
      const skin = SKINS[(idx + b) % SKINS.length]!;
      const bot: AgarPlayerState = {
        playerId: botId,
        nickname: `${BOT_NAMES[b % BOT_NAMES.length]} [BOT]`,
        isBot: true,
        color,
        skin,
        alive: false,
        eliminated: false,
        respawnAt: null,
        targetX: settings.arenaSize / 2,
        targetY: settings.arenaSize / 2,
        cells: [],
        peakMass: 20,
        kills: 0,
        pelletsEaten: 0,
        connected: true,
      };
      spawnPlayerCell(state, bot, now);
      playerStates[botId] = bot;
    }

    return state;
  },

  handleEvent(
    state: AgarGameState,
    playerId: string,
    eventType: string,
    payload: unknown,
    now: number
  ) {
    if (eventType === "end_match") {
      if (playerId !== state.hostId) {
        return { state, changed: false, error: "Only the host can end the match early." };
      }
      return { state, changed: true, finished: buildResults(state) };
    }

    const player = state.players[playerId];
    if (!player) {
      return { state, changed: false, error: "Spectators cannot control cells." };
    }

    if (eventType === "set_target") {
      const parsed = TargetSchema.safeParse(payload);
      if (!parsed.success) return { state, changed: false };
      player.targetX = clamp(parsed.data.x, 0, state.settings.arenaSize);
      player.targetY = clamp(parsed.data.y, 0, state.settings.arenaSize);
      // Do not trigger immediate full-room broadcast; the 20Hz loop broadcasts cleanly.
      return { state, changed: false };
    }

    if (eventType === "set_skin") {
      const parsed = SkinSchema.safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid skin." };
      if (parsed.data.skin) player.skin = parsed.data.skin;
      if (parsed.data.color) player.color = parsed.data.color;
      return { state, changed: true };
    }

    if (eventType === "split") {
      const did = splitPlayerCells(state, player, now);
      return { state, changed: did };
    }

    if (eventType === "eject") {
      const did = ejectPlayerMass(state, player, now);
      return { state, changed: did };
    }

    return { state, changed: false, error: "Unknown event" };
  },

  onTick(state: AgarGameState, now: number) {
    const dtMs = Math.max(10, Math.min(120, now - state.lastTickAt));
    state.lastTickAt = now;

    stepArenaPhysics(state, dtMs / 1000, now);

    if (now >= state.endsAt) {
      return { state, changed: true, finished: buildResults(state) };
    }

    if (state.settings.mode === "survival") {
      const humanPlayers = Object.values(state.players).filter((p) => !p.isBot);
      const aliveHumans = humanPlayers.filter((p) => p.alive);
      const aliveAll = Object.values(state.players).filter((p) => p.alive);

      if (
        (humanPlayers.length > 1 && aliveHumans.length <= 1 && aliveAll.length <= 1) ||
        (humanPlayers.length === 1 && !humanPlayers[0]!.alive)
      ) {
        return { state, changed: true, finished: buildResults(state) };
      }
    }

    return { state, changed: true };
  },

  onPlayerDisconnect(state: AgarGameState, playerId: string) {
    const p = state.players[playerId];
    if (p) {
      p.connected = false;
      return { state, changed: true };
    }
    return { state, changed: false };
  },

  onPlayerReconnect(state: AgarGameState, playerId: string) {
    const p = state.players[playerId];
    if (p) {
      p.connected = true;
      return { state, changed: true };
    }
    return { state, changed: false };
  },

  viewFor(state: AgarGameState, playerId: string) {
    const me = state.players[playerId] ?? null;
    const leaderboard = buildLeaderboard(state);

    // Camera center: viewer's cells center-of-mass, or leader if spectating/respawning
    let camX = state.settings.arenaSize / 2;
    let camY = state.settings.arenaSize / 2;
    let camMass = 20;
    let spectatingName: string | null = null;

    if (me && me.alive && me.cells.length > 0) {
      let sumMass = 0;
      let sumX = 0;
      let sumY = 0;
      for (const c of me.cells) {
        sumMass += c.mass;
        sumX += c.x * c.mass;
        sumY += c.y * c.mass;
      }
      camX = sumX / sumMass;
      camY = sumY / sumMass;
      camMass = sumMass;
    } else {
      const topAlive = leaderboard.find((r) => r.alive);
      const target = topAlive ? state.players[topAlive.playerId] : null;
      if (target && target.cells.length > 0) {
        camX = target.cells[0]!.x;
        camY = target.cells[0]!.y;
        camMass = Math.max(20, topAlive!.mass);
        spectatingName = target.nickname;
      }
    }

    const zoomOutScale = Math.max(1, Math.pow(camMass / 20, 0.25));
    const halfW = 1250 * zoomOutScale;
    const halfH = 850 * zoomOutScale;

    const inView = (x: number, y: number, r = 0) =>
      Math.abs(x - camX) <= halfW + r && Math.abs(y - camY) <= halfH + r;

    const visibleCells: Array<{
      id: string;
      ownerId: string;
      nickname: string;
      color: string;
      skin: AgarSkin;
      x: number;
      y: number;
      radius: number;
      mass: number;
      isSelf: boolean;
    }> = [];

    for (const p of Object.values(state.players)) {
      if (!p.alive) continue;
      for (const c of p.cells) {
        if (inView(c.x, c.y, c.radius)) {
          visibleCells.push({
            id: c.id,
            ownerId: c.ownerId,
            nickname: p.nickname,
            color: p.color,
            skin: p.skin,
            x: Math.round(c.x * 10) / 10,
            y: Math.round(c.y * 10) / 10,
            radius: Math.round(c.radius * 10) / 10,
            mass: Math.round(c.mass),
            isSelf: p.playerId === playerId,
          });
        }
      }
    }

    const visibleFoods = state.foods
      .filter((f) => inView(f.x, f.y, f.radius))
      .map((f) => ({
        id: f.id,
        x: Math.round(f.x),
        y: Math.round(f.y),
        radius: f.radius,
        color: f.color,
      }));

    const visibleEjects = state.ejects
      .filter((e) => inView(e.x, e.y, e.radius))
      .map((e) => ({
        id: e.id,
        x: Math.round(e.x),
        y: Math.round(e.y),
        radius: Math.round(e.radius * 10) / 10,
        color: e.color,
      }));

    const visibleViruses = state.viruses
      .filter((v) => inView(v.x, v.y, v.radius))
      .map((v) => ({
        id: v.id,
        x: Math.round(v.x),
        y: Math.round(v.y),
        radius: Math.round(v.radius * 10) / 10,
      }));

    return {
      mode: state.settings.mode,
      arenaSize: state.settings.arenaSize,
      maxCells: state.settings.maxCells,
      hostId: state.hostId,
      startedAt: state.startedAt,
      endsAt: state.endsAt,
      cameraX: Math.round(camX * 10) / 10,
      cameraY: Math.round(camY * 10) / 10,
      selfAlive: me?.alive ?? false,
      selfEliminated: me?.eliminated ?? false,
      selfRespawnAt: me?.respawnAt ?? null,
      selfMass: me ? Math.round(totalPlayerMass(me)) : 0,
      selfPeakMass: me?.peakMass ?? 0,
      selfKills: me?.kills ?? 0,
      selfCellCount: me?.cells.length ?? 0,
      selfSkin: me?.skin ?? "solid",
      selfColor: me?.color ?? AGAR_COLORS[0],
      spectatingName,
      cells: visibleCells,
      foods: visibleFoods,
      ejects: visibleEjects,
      viruses: visibleViruses,
      leaderboard: leaderboard.slice(0, 10),
      recentEvents: state.recentEvents,
    };
  },
};
