import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const FlagPlay = lazy(() =>
  import("./FlagPlay").then((m) => ({ default: m.FlagPlay }))
);

export const flagClientModule: ClientGameModule = {
  id: "flag-frenzy",
  PlayScreen: FlagPlay,
};
