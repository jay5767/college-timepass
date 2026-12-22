import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const TennisPlay = lazy(() =>
  import("./TennisPlay").then((m) => ({ default: m.TennisPlay }))
);

export const tennisClientModule: ClientGameModule = {
  id: "tennis",
  PlayScreen: TennisPlay,
};
