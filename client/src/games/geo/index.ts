import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const GeoPlay = lazy(() =>
  import("./GeoPlay").then((m) => ({ default: m.GeoPlay }))
);

export const geoClientModule: ClientGameModule = {
  id: "geo-detective",
  PlayScreen: GeoPlay,
};
