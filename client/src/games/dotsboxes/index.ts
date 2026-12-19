import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const DotsBoxesPlay = lazy(() =>
  import("./DotsBoxesPlay").then((m) => ({ default: m.DotsBoxesPlay }))
);

export const dotsBoxesClientModule: ClientGameModule = {
  id: "dots-and-boxes",
  PlayScreen: DotsBoxesPlay,
};
