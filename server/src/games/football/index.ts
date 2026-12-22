import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import { assignSpawnPositions, stepBots } from "./bots.js";
import {
  createPhysicsWorld,
  detectGoalNet,
  FIXED_STEP_MS,
  kickBallForPlayer,
  resetPositionsToSpawn,
  stepFootballPhysics,
} from "./physics.js";
import {
  activatePlayerPowerUp,
  applyOngoingPowerUpEffects,
  collectPickups,
  maybeSpawnPickup,
} from "./powerups.js";
import type {
  FootballInput,
  FootballParticipant,
  FootballSettings,
  FootballState,
  FootballView,
  NetDef,
} from "./types.js";

export const footballSettingsSchema = z.object({
  mode: z.enum(["2v2", "ffa"]),
  ffaLayout: z.enum(["4side", "corner"]),
  ffaScoringRule: z.enum(["points", "lives"]),
  fieldSize: z.enum(["small", "medium", "large"]),
  matchLength: z.enum(["1m", "3m", "5m", "goals_3", "goals_5"]),
  ballPreset: z.enum(["normal", "light", "heavy"]),
  botCount: z.coerce.number().int().min(0).max(4),
  botBehavior: z.enum(["static", "movable"]),
  botDifficulty: z.enum(["easy", "medium", "hard"]),
  powerUpsEnabled: z.boolean(),
  teamAssignment: z.enum(["auto", "manual"]),
});

export const DEFAULT_FOOTBALL_SETTINGS: FootballSettings = {
  mode: "2v2",
  ffaLayout: "4side",
  ffaScoringRule: "points",
  fieldSize: "medium",
  matchLength: "3m",
  ballPreset: "normal",
  botCount: 2,
  botBehavior: "movable",
  botDifficulty: "medium",
  powerUpsEnabled: true,
  teamAssignment: "auto",
};

export const FOOTBALL_META: GameMeta = {
  id: "football",
  name: "Football",
  description:
    "Top-down physics arena: pass, charge kicks, trigger power-ups, and score in 2v2 or 4-way FFA.",
  minPlayers: 1,
  maxPlayers: 4,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Drive your player around the arena, charge kicks to shoot the ball into opponent nets, and use power-ups to outplay rivals.",
    steps: [
      "Desktop: Move with WASD or Arrow keys. Hold Spacebar (or click) to charge kick power and release to shoot. Press Shift or Q to activate a collected power-up.",
      "Mobile: Rotate to landscape. Use the left touch joystick to move, hold/release Kick on the right to shoot, and tap Power above Kick.",
      "In 2v2, defend your side's net and score on the opponent's end. In 1v1v1v1, defend your own net and score in any rival net.",
    ],
  },
  defaultSettings: { ...DEFAULT_FOOTBALL_SETTINGS },
  settingsSchema: [
    {
      key: "mode",
      label: "Game Mode",
      type: "select",
      options: [
        { value: "2v2", label: "2 v 2 (Teams)" },
        { value: "ffa", label: "1 v 1 v 1 v 1 (Free-for-All)" },
      ],
    },
    {
      key: "ffaLayout",
      label: "FFA Net Layout",
      type: "select",
      options: [
        { value: "4side", label: "4-Side Nets" },
        { value: "corner", label: "4-Corner Nets" },
      ],
    },
    {
      key: "ffaScoringRule",
      label: "FFA Scoring",
      type: "select",
      options: [
        { value: "points", label: "Points (+1 / -1)" },
        { value: "lives", label: "Lives (3 Lives Each)" },
      ],
    },
    {
      key: "fieldSize",
      label: "Field Size",
      type: "select",
      options: [
        { value: "small", label: "Small" },
        { value: "medium", label: "Medium" },
        { value: "large", label: "Large" },
      ],
    },
    {
      key: "matchLength",
      label: "Match Length",
      type: "select",
      options: [
        { value: "1m", label: "1 Minute" },
        { value: "3m", label: "3 Minutes" },
        { value: "5m", label: "5 Minutes" },
        { value: "goals_3", label: "First to 3 Goals" },
        { value: "goals_5", label: "First to 5 Goals" },
      ],
    },
    {
      key: "ballPreset",
      label: "Ball Weight & Size",
      type: "select",
      options: [
        { value: "normal", label: "Normal" },
        { value: "light", label: "Light & Fast" },
        { value: "heavy", label: "Heavy" },
      ],
    },
    {
      key: "botCount",
      label: "Bots",
      type: "select",
      options: [
        { value: "0", label: "0 Bots" },
        { value: "1", label: "1 Bot" },
        { value: "2", label: "2 Bots" },
        { value: "3", label: "3 Bots" },
        { value: "4", label: "4 Bots" },
      ],
    },
    {
      key: "botBehavior",
      label: "Bot Behavior",
      type: "select",
      options: [
        { value: "movable", label: "Movable" },
        { value: "static", label: "Static" },
      ],
    },
    {
      key: "botDifficulty",
      label: "Bot Difficulty",
      type: "select",
      options: [
        { value: "easy", label: "Easy" },
        { value: "medium", label: "Medium" },
        { value: "hard", label: "Hard" },
      ],
    },
    {
      key: "powerUpsEnabled",
      label: "Power-Ups",
      type: "boolean",
    },
    {
      key: "teamAssignment",
      label: "2v2 Team Setup",
      type: "select",
      options: [
        { value: "auto", label: "Auto Balance" },
        { value: "manual", label: "Allow Manual Switch" },
      ],
    },
  ],
};

function parseMatchConfig(matchLength: FootballSettings["matchLength"]): {
  durationMs: number | null;
  goalTarget: number | null;
} {
  switch (matchLength) {
    case "1m":
      return { durationMs: 60_000, goalTarget: null };
    case "3m":
      return { durationMs: 180_000, goalTarget: null };
    case "5m":
      return { durationMs: 300_000, goalTarget: null };
    case "goals_3":
      return { durationMs: null, goalTarget: 3 };
    case "goals_5":
      return { durationMs: null, goalTarget: 5 };
  }
}

function clampInput(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : 0;
  return Math.max(-1, Math.min(1, n));
}

function buildResults(state: FootballState): GameResultSummary {
  const participants = [...state.participants];

  let winnerIds: string[] = [];
  let winnerName = "Draw";

  if (state.settings.mode === "2v2") {
    const { A, B } = state.teamScores;
    if (A > B) {
      winnerIds = participants.filter((p) => p.team === "A").map((p) => p.id);
      winnerName = `Team A (${A} - ${B})`;
    } else if (B > A) {
      winnerIds = participants.filter((p) => p.team === "B").map((p) => p.id);
      winnerName = `Team B (${B} - ${A})`;
    } else {
      winnerIds = participants.map((p) => p.id);
      winnerName = `Tie (${A} - ${B})`;
    }
  } else {
    const sorted = [...participants].sort((a, b) => {
      if (state.settings.ffaScoringRule === "lives") {
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        if (b.lives !== a.lives) return b.lives - a.lives;
      }
      if (b.score !== a.score) return b.score - a.score;
      return b.goals - a.goals;
    });
    const top = sorted[0];
    if (top) {
      const tied = sorted.filter((p) =>
        state.settings.ffaScoringRule === "lives"
          ? p.lives === top.lives && p.eliminated === top.eliminated && p.score === top.score
          : p.score === top.score && p.goals === top.goals
      );
      winnerIds = tied.map((p) => p.id);
      winnerName =
        tied.length > 1
          ? `Tie: ${tied.map((p) => p.nickname).join(" & ")}`
          : top.nickname;
    }
  }

  const ranked = [...participants].sort((a, b) => {
    if (state.settings.mode === "2v2") {
      const teamDiff =
        (b.team === "A" ? state.teamScores.A : state.teamScores.B) -
        (a.team === "A" ? state.teamScores.A : state.teamScores.B);
      if (teamDiff !== 0) return teamDiff;
    } else if (state.settings.ffaScoringRule === "lives") {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (b.lives !== a.lives) return b.lives - a.lives;
    }
    if (b.score !== a.score) return b.score - a.score;
    return b.goals - a.goals;
  });

  const rankings: GameRankingEntry[] = ranked.map((p, idx) => ({
    playerId: p.id,
    nickname: p.isBot ? `${p.nickname} [BOT]` : p.nickname,
    score: state.settings.mode === "2v2" ? p.goals : p.score,
    rank: idx + 1,
    isWinner: winnerIds.includes(p.id),
    stats:
      state.settings.mode === "2v2"
        ? `Team ${p.team} • ${p.goals} goal${p.goals === 1 ? "" : "s"}`
        : state.settings.ffaScoringRule === "lives"
          ? `${p.lives} lives • ${p.goals} goals`
          : `${p.score} pts • ${p.goals} goals`,
  }));

  const topScorer = [...participants].sort((a, b) => b.goals - a.goals)[0];
  const awards: AwardEntry[] = [];
  if (topScorer && topScorer.goals > 0) {
    awards.push({
      title: "Golden Boot",
      playerId: topScorer.id,
      playerName: topScorer.nickname,
      detail: `${topScorer.goals} goal${topScorer.goals === 1 ? "" : "s"} scored`,
    });
  }

  return {
    gameId: "football",
    rankings,
    awards,
    summaryNote: winnerName,
    details: {
      teamScores: state.teamScores,
      mode: state.settings.mode,
    },
  };
}

function finishMatch(state: FootballState, winnerLabel: string): GameResultSummary {
  state.phase = "GAME_OVER";
  state.winnerLabel = winnerLabel;
  return buildResults(state);
}

function resolveGoalScored(
  state: FootballState,
  net: NetDef,
  now: number
): GameResultSummary | undefined {
  const { settings, participants } = state;

  if (settings.mode === "2v2") {
    const scoringTeam: "A" | "B" = net.ownerId === "A" ? "B" : "A";
    state.teamScores[scoringTeam] += 1;

    const lastTouch = participants.find((p) => p.id === state.lastTouchPlayerId);
    let scorerName = `Team ${scoringTeam}`;
    if (lastTouch && lastTouch.team === scoringTeam) {
      lastTouch.goals += 1;
      lastTouch.score += 1;
      scorerName = lastTouch.nickname;
    }

    state.lastScorerName = scorerName;
    state.lastScoringTeam = scoringTeam;

    if (state.goalTarget !== null && state.teamScores[scoringTeam] >= state.goalTarget) {
      return finishMatch(
        state,
        `Team ${scoringTeam} Wins (${state.teamScores.A} - ${state.teamScores.B})`
      );
    }

    state.phase = "GOAL_PAUSE";
    state.goalPauseUntil = now + 1800;
    return undefined;
  }

  // Free-for-All (1v1v1v1)
  const victim = participants.find((p) => p.id === net.ownerId);
  let scorer = participants.find(
    (p) => p.id === state.lastTouchPlayerId && p.id !== net.ownerId && !p.eliminated
  );

  if (!scorer) {
    // Own-goal or untouched: attribute to closest non-victim active player if any
    const candidates = participants.filter((p) => p.id !== net.ownerId && !p.eliminated);
    scorer = candidates[0];
  }

  if (scorer) {
    scorer.goals += 1;
    scorer.score += 1;
  }

  if (victim) {
    if (settings.ffaScoringRule === "lives") {
      victim.lives = Math.max(0, victim.lives - 1);
      if (victim.lives === 0) {
        victim.eliminated = true;
      }
    } else {
      victim.score -= 1;
    }
  }

  state.lastScorerName = scorer ? scorer.nickname : "Goal!";
  state.lastScoringTeam = null;

  if (settings.ffaScoringRule === "lives") {
    const alive = participants.filter((p) => !p.eliminated);
    if (alive.length <= 1) {
      const champ = alive[0];
      return finishMatch(state, champ ? `${champ.nickname} Wins!` : "Match Complete");
    }
  } else if (state.goalTarget !== null && scorer && scorer.score >= state.goalTarget) {
    return finishMatch(state, `${scorer.nickname} Wins!`);
  }

  state.phase = "GOAL_PAUSE";
  state.goalPauseUntil = now + 1800;
  return undefined;
}

export const footballServerModule: ServerGameModule<FootballState, FootballSettings> = {
  meta: FOOTBALL_META,
  settingsSchema: footballSettingsSchema,
  defaultSettings: DEFAULT_FOOTBALL_SETTINGS,

  initGame(players: RoomPlayer[], settings: FootballSettings, now: number): FootballState {
    const humans = players.slice(0, 4);
    const maxSlots = 4;
    const desiredBots = Math.min(settings.botCount, Math.max(0, maxSlots - humans.length));
    const hostPlayer = humans.find((p) => p.isHost) ?? humans[0];

    const participants: FootballParticipant[] = [];
    humans.forEach((p, idx) => {
      participants.push({
        id: p.id,
        nickname: p.nickname,
        isBot: false,
        disconnectedAsBot: false,
        connected: p.connected,
        team: settings.mode === "2v2" ? (idx % 2 === 0 ? "A" : "B") : null,
        slotIndex: idx,
        spawnX: 0,
        spawnY: 0,
        score: 0,
        goals: 0,
        lives: 3,
        eliminated: false,
        input: { moveX: 0, moveY: 0 },
        heldPowerUp: null,
        activePowerUp: null,
        powerUpUntil: 0,
        frozenUntil: 0,
        strikeCharged: false,
        lastKickAt: 0,
      });
    });

    for (let i = 0; i < desiredBots; i++) {
      const slotIndex = participants.length;
      const teamA = participants.filter((p) => p.team === "A").length;
      const teamB = participants.filter((p) => p.team === "B").length;
      const team: "A" | "B" | null =
        settings.mode === "2v2" ? (teamA <= teamB ? "A" : "B") : null;

      participants.push({
        id: `bot-${i + 1}`,
        nickname: `Bot ${i + 1}`,
        isBot: true,
        disconnectedAsBot: false,
        connected: true,
        team,
        slotIndex,
        spawnX: 0,
        spawnY: 0,
        score: 0,
        goals: 0,
        lives: 3,
        eliminated: false,
        input: { moveX: 0, moveY: 0 },
        heldPowerUp: null,
        activePowerUp: null,
        powerUpUntil: 0,
        frozenUntil: 0,
        strikeCharged: false,
        lastKickAt: 0,
      });
    }

    const world = createPhysicsWorld(settings, participants);
    const { durationMs, goalTarget } = parseMatchConfig(settings.matchLength);

    const state: FootballState = {
      settings: { ...settings },
      hostId: hostPlayer?.id ?? "",
      phase: "PLAY",
      startedAt: now,
      matchEndsAt: durationMs !== null ? now + durationMs : null,
      goalTarget,
      goalPauseUntil: null,
      lastScorerName: null,
      lastScoringTeam: null,
      teamScores: { A: 0, B: 0 },
      participants,
      pickups: [],
      nextPickupAt: now + 4500,
      lastPhysicsAt: now,
      physicsAccumulatorMs: 0,
      lastTouchPlayerId: null,
      winnerLabel: null,
      world,
    };

    resetPositionsToSpawn(state);
    return state;
  },

  handleEvent(
    state: FootballState,
    playerId: string,
    eventType: string,
    payload: unknown,
    now: number
  ) {
    if (state.phase === "GAME_OVER") {
      return { state, changed: false, error: "Match is already over" };
    }

    const actor = state.participants.find((p) => p.id === playerId);
    if (!actor || actor.eliminated) {
      return { state, changed: false, error: "Player is not active in match" };
    }

    if (eventType === "input") {
      const data = (payload ?? {}) as Partial<FootballInput>;
      let mx = clampInput(data.moveX);
      let my = clampInput(data.moveY);
      const len = Math.hypot(mx, my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }
      actor.input = { moveX: mx, moveY: my };

      if (state.phase === "PLAY") {
        if (typeof data.kickPower === "number" && data.kickPower > 0) {
          kickBallForPlayer(state, actor, Math.min(1, Math.max(0.1, data.kickPower)), now);
        }
        if (data.triggerPower) {
          activatePlayerPowerUp(state, actor, now);
        }
      }
      return { state, changed: true };
    }

    if (eventType === "switch_team") {
      if (state.settings.mode !== "2v2" || state.settings.teamAssignment !== "manual") {
        return { state, changed: false, error: "Team switching is disabled" };
      }
      actor.team = actor.team === "A" ? "B" : "A";
      assignSpawnPositions(state.settings, state.participants);
      return { state, changed: true };
    }

    return { state, changed: false, error: `Unknown event: ${eventType}` };
  },

  onTick(state: FootballState, now: number) {
    if (state.phase === "GAME_OVER") {
      return { state, changed: false };
    }

    if (state.phase === "GOAL_PAUSE") {
      if (state.goalPauseUntil !== null && now >= state.goalPauseUntil) {
        resetPositionsToSpawn(state);
        state.phase = "PLAY";
        state.goalPauseUntil = null;
        state.lastScorerName = null;
        state.lastScoringTeam = null;
        state.lastTouchPlayerId = null;
        state.lastPhysicsAt = now;
        state.physicsAccumulatorMs = 0;
        return { state, changed: true };
      }
      state.lastPhysicsAt = now;
      return { state, changed: false };
    }

    // Check timed match end
    if (state.matchEndsAt !== null && now >= state.matchEndsAt) {
      const label =
        state.settings.mode === "2v2"
          ? state.teamScores.A > state.teamScores.B
            ? `Team A Wins (${state.teamScores.A} - ${state.teamScores.B})`
            : state.teamScores.B > state.teamScores.A
              ? `Team B Wins (${state.teamScores.B} - ${state.teamScores.A})`
              : `Draw (${state.teamScores.A} - ${state.teamScores.B})`
          : "Time Up!";
      const finished = finishMatch(state, label);
      return { state, changed: true, finished };
    }

    const dt = Math.min(80, Math.max(0, now - state.lastPhysicsAt));
    state.lastPhysicsAt = now;
    state.physicsAccumulatorMs += dt;

    let stepped = false;
    while (state.physicsAccumulatorMs >= FIXED_STEP_MS) {
      state.physicsAccumulatorMs -= FIXED_STEP_MS;
      stepBots(state, now);
      applyOngoingPowerUpEffects(state, now);
      stepFootballPhysics(state, now);
      collectPickups(state);
      stepped = true;

      const scoredNet = detectGoalNet(state);
      if (scoredNet) {
        const finished = resolveGoalScored(state, scoredNet, now);
        return { state, changed: true, finished };
      }
    }

    maybeSpawnPickup(state, now);

    return { state, changed: stepped };
  },

  onPlayerDisconnect(state: FootballState, playerId: string) {
    const actor = state.participants.find((p) => p.id === playerId);
    if (!actor) return { state, changed: false };
    actor.connected = false;
    actor.disconnectedAsBot = true;
    actor.isBot = true;
    actor.input = { moveX: 0, moveY: 0 };
    return { state, changed: true };
  },

  onPlayerReconnect(state: FootballState, playerId: string) {
    const actor = state.participants.find((p) => p.id === playerId);
    if (!actor) return { state, changed: false };
    actor.connected = true;
    actor.disconnectedAsBot = false;
    actor.isBot = false;
    actor.input = { moveX: 0, moveY: 0 };
    return { state, changed: true };
  },

  viewFor(state: FootballState): FootballView {
    const now = Date.now();
    const { world, settings } = state;
    const ballPos = world.ball.position;
    const ballVel = world.ball.velocity;

    return {
      phase: state.phase,
      mode: settings.mode,
      ffaLayout: settings.ffaLayout,
      ffaScoringRule: settings.ffaScoringRule,
      teamAssignment: settings.teamAssignment,
      fieldWidth: world.fieldWidth,
      fieldHeight: world.fieldHeight,
      ballRadius: world.ballRadius,
      playerRadius: world.playerRadius,
      ball: {
        x: Math.round(ballPos.x * 10) / 10,
        y: Math.round(ballPos.y * 10) / 10,
        vx: Math.round(ballVel.x * 10) / 10,
        vy: Math.round(ballVel.y * 10) / 10,
        angle: Math.round(world.ball.angle * 100) / 100,
        spin: Math.round(world.ball.angularVelocity * 1000) / 1000,
      },
      nets: world.nets,
      players: state.participants.map((p) => {
        const body = world.playerBodies.get(p.id);
        return {
          id: p.id,
          nickname: p.nickname,
          isBot: p.isBot,
          connected: p.connected,
          team: p.team,
          slotIndex: p.slotIndex,
          x: Math.round((body?.position.x ?? p.spawnX) * 10) / 10,
          y: Math.round((body?.position.y ?? p.spawnY) * 10) / 10,
          vx: Math.round((body?.velocity.x ?? 0) * 10) / 10,
          vy: Math.round((body?.velocity.y ?? 0) * 10) / 10,
          score: p.score,
          goals: p.goals,
          lives: p.lives,
          eliminated: p.eliminated,
          heldPowerUp: p.heldPowerUp,
          activePowerUp: p.activePowerUp && now < p.powerUpUntil ? p.activePowerUp : null,
          frozen: now < p.frozenUntil,
          strikeCharged: p.strikeCharged,
        };
      }),
      pickups: state.pickups,
      teamScores: state.teamScores,
      timeLeftSec:
        state.matchEndsAt !== null ? Math.max(0, Math.ceil((state.matchEndsAt - now) / 1000)) : null,
      goalTarget: state.goalTarget,
      lastScorerName: state.lastScorerName,
      lastScoringTeam: state.lastScoringTeam,
      winnerLabel: state.winnerLabel,
      serverTime: now,
    };
  },
};
