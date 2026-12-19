import type { z } from "zod";
import {
  FEATURE_FLAGS,
  PLANNED_GAME_CATALOG,
  type GameMeta,
  type GameResultSummary,
  type RoomPlayer,
} from "@ctp/shared";

export interface GameTickResult<TState = unknown> {
  state: TState;
  changed: boolean;
  finished?: GameResultSummary;
}

export interface ServerGameModule<TState = unknown, TSettings = Record<string, unknown>> {
  meta: GameMeta;
  settingsSchema: z.ZodType<TSettings>;
  defaultSettings: TSettings;
  initGame(players: RoomPlayer[], settings: TSettings, now: number): TState;
  handleEvent(
    state: TState,
    playerId: string,
    eventType: string,
    payload: unknown,
    now: number
  ): { state: TState; changed: boolean; error?: string; finished?: GameResultSummary };
  onTick?(state: TState, now: number): GameTickResult<TState>;
  /** Optional tick cadence in ms (< 250 uses the high-frequency real-time loop). */
  tickIntervalMs?: number;
  onPlayerDisconnect?(state: TState, playerId: string, now: number): GameTickResult<TState>;
  onPlayerReconnect?(state: TState, playerId: string, now: number): GameTickResult<TState>;
  viewFor(state: TState, playerId: string): unknown;
}

export class GameRegistry {
  private readonly modules = new Map<string, ServerGameModule<any, any>>();
  private readonly enabledIds: Set<string>;

  constructor(enabledIds: readonly string[] = FEATURE_FLAGS.enabledGameIds) {
    this.enabledIds = new Set(enabledIds);
  }

  register<TState, TSettings>(mod: ServerGameModule<TState, TSettings>): void {
    this.modules.set(mod.meta.id, {
      ...mod,
      meta: { ...mod.meta, implemented: true },
    });
  }

  get(gameId: string): ServerGameModule<any, any> | undefined {
    if (!this.enabledIds.has(gameId)) return undefined;
    return this.modules.get(gameId);
  }

  has(gameId: string): boolean {
    return this.enabledIds.has(gameId) && this.modules.has(gameId);
  }

  /** Returns enabled games in catalog, overridden with live registered metadata. */
  listCatalog(): GameMeta[] {
    const byId = new Map<string, GameMeta>();
    for (const planned of PLANNED_GAME_CATALOG) {
      if (this.enabledIds.has(planned.id)) {
        byId.set(planned.id, { ...planned, implemented: false });
      }
    }
    for (const [id, mod] of this.modules.entries()) {
      if (this.enabledIds.has(id)) {
        byId.set(id, { ...mod.meta, implemented: true });
      }
    }
    return Array.from(byId.values());
  }
}
