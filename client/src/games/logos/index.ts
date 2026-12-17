import { lazy } from "react";
import type { ClientGameModule } from "../../registry/GameRegistry";

const LogoPlay = lazy(() =>
  import("./LogoPlay").then((m) => ({ default: m.LogoPlay }))
);

export const logoClientModule: ClientGameModule = {
  id: "guess-the-logo",
  PlayScreen: LogoPlay,
};
