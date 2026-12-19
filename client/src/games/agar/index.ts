import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const AgarPlay = lazy(() =>
  import("./AgarPlay").then((m) => ({ default: m.AgarPlay }))
);

export const agarClientModule: ClientGameModule = {
  id: "agar-arena",
  PlayScreen: AgarPlay,
};
