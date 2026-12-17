import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const EmojiPlay = lazy(() =>
  import("./EmojiPlay").then((m) => ({ default: m.EmojiPlay }))
);

export const emojiClientModule: ClientGameModule = {
  id: "emoji-decoder",
  PlayScreen: EmojiPlay,
};
