import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const TriviaPlay = lazy(() => import("./TriviaPlay"));

export const triviaClientModule: ClientGameModule = {
  id: "trivia-blitz",
  PlayScreen: TriviaPlay,
};
