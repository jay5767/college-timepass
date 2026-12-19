import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const BusinessPlay = lazy(() =>
  import("./BusinessPlay").then((m) => ({ default: m.BusinessPlay }))
);

export const businessClientModule: ClientGameModule = {
  id: "business-cities",
  PlayScreen: BusinessPlay,
};
