import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const HigherLowerPlay = lazy(() =>
  import("./HigherLowerPlay").then((m) => ({ default: m.HigherLowerPlay }))
);

export const higherLowerClientModule: ClientGameModule = {
  id: "higher-or-lower",
  PlayScreen: HigherLowerPlay,
};
