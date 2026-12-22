import { z } from "zod";
import type { GameMeta, RoomPlayer } from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";

export interface CarromSettings {
  difficulty: "easy" | "medium" | "hard";
  humanColor: "white" | "black";
}

export interface CarromState {
  settings: CarromSettings;
  startedAt: number;
}

export const carromSettingsSchema = z.object({
  difficulty: z.enum(["easy", "medium", "hard"]),
  humanColor: z.enum(["white", "black"]),
});

const DEFAULT_CARROM_SETTINGS: CarromSettings = {
  difficulty: "medium",
  humanColor: "white",
};

export const CARROM_META: GameMeta = {
  id: "carrom",
  name: "Carrom",
  description: "Realistic 1–4 player Carrom board with carved wooden pieces, authentic acoustics, and AI.",
  minPlayers: 1,
  maxPlayers: 4,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Slide the striker along the baseline, pull back like a slingshot to aim and set power, and pocket all 9 of your coins plus the Queen!",
    steps: [
      "Slide along the bottom baseline to position your striker before each shot.",
      "Drag back on the striker to aim with the bounce-preview line and release to shoot.",
      "Pocket your own coins (+1) to keep your turn; pocket the red Queen (+3) on the same shot as an own coin to claim it.",
    ],
  },
  defaultSettings: { ...DEFAULT_CARROM_SETTINGS },
  settingsSchema: [
    {
      key: "difficulty",
      label: "AI Difficulty",
      type: "select",
      options: [
        { value: "easy", label: "Easy" },
        { value: "medium", label: "Medium" },
        { value: "hard", label: "Hard" },
      ],
    },
    {
      key: "humanColor",
      label: "Your Coins",
      type: "select",
      options: [
        { value: "white", label: "Play White" },
        { value: "black", label: "Play Black" },
      ],
    },
  ],
};

export const carromServerModule: ServerGameModule<CarromState, CarromSettings> = {
  meta: CARROM_META,
  settingsSchema: carromSettingsSchema,
  defaultSettings: DEFAULT_CARROM_SETTINGS,

  initGame(_players: RoomPlayer[], settings: CarromSettings, now: number): CarromState {
    return {
      settings: { ...settings },
      startedAt: now,
    };
  },

  handleEvent(state: CarromState) {
    return { state, changed: false };
  },

  viewFor(state: CarromState) {
    return {
      difficulty: state.settings.difficulty,
      humanColor: state.settings.humanColor,
      startedAt: state.startedAt,
    };
  },
};
