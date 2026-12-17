import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const SpotPlay = lazy(() =>
  import("./SpotPlay").then((m) => ({ default: m.SpotPlay }))
);

export const spotClientModule: ClientGameModule = {
  id: "spot-the-difference",
  PlayScreen: SpotPlay,
};
