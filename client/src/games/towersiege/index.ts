import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const TowerSiegePlay = lazy(() =>
  import("./TowerSiegePlay").then((m) => ({ default: m.TowerSiegePlay }))
);

export const towerSiegeClientModule: ClientGameModule = {
  id: "tower-siege",
  PlayScreen: TowerSiegePlay,
};
