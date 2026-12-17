import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

export const wordChainClientModule: ClientGameModule = {
  id: "word-chain",
  PlayScreen: lazy(() => import("./WordChainPlay")),
};
