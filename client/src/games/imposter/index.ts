import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

export const imposterClientModule: ClientGameModule = {
  id: "imposter",
  PlayScreen: lazy(() => import("./ImposterPlay")),
};
