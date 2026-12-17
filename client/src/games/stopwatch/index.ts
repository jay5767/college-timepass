import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const StopwatchPlay = lazy(() => import("./StopwatchPlay"));
const StopwatchResults = lazy(() => import("./StopwatchResults"));

export const stopwatchClientModule: ClientGameModule = {
  id: "stopwatch",
  PlayScreen: StopwatchPlay,
  ResultsScreen: StopwatchResults,
};
