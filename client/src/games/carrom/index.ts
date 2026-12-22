import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const CarromPlay = lazy(() =>
  import("./CarromPlay").then((m) => ({ default: m.CarromPlay }))
);

export const carromClientModule: ClientGameModule = {
  id: "carrom",
  PlayScreen: CarromPlay,
};
