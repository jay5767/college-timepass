import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const FootballPlay = lazy(() =>
  import("./FootballPlay").then((m) => ({ default: m.FootballPlay }))
);

export const footballClientModule: ClientGameModule = {
  id: "football",
  PlayScreen: FootballPlay,
};
