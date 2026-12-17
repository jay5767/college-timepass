import type { ComponentType, LazyExoticComponent } from "react";
import type { GameMeta, GameResultSummary, RoomSnapshot } from "@ctp/shared";

export interface GameSettingsPanelProps {
  meta: GameMeta;
  settings: Record<string, unknown>;
  isHost: boolean;
  onChange: (patch: Record<string, unknown>) => void;
}

export interface GamePlayProps {
  room: RoomSnapshot;
  sendAction: (type: string, payload?: unknown) => Promise<{ ok: boolean; error?: string }>;
}

export interface GameResultsProps {
  room: RoomSnapshot;
  result: GameResultSummary;
}

export interface ClientGameModule {
  id: string;
  SettingsPanel?: ComponentType<GameSettingsPanelProps>;
  PlayScreen: LazyExoticComponent<ComponentType<GamePlayProps>> | ComponentType<GamePlayProps>;
  ResultsScreen?: LazyExoticComponent<ComponentType<GameResultsProps>> | ComponentType<GameResultsProps>;
}

const clientModules = new Map<string, ClientGameModule>();

export function registerClientGame(mod: ClientGameModule): void {
  clientModules.set(mod.id, mod);
}

export function getClientGame(id: string): ClientGameModule | undefined {
  return clientModules.get(id);
}
