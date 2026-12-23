import type { GameRegistry } from "../core/GameRegistry.js";
import { imposterServerModule } from "./imposter/index.js";
import { wordChainServerModule } from "./wordchain/index.js";
import { stopwatchServerModule } from "./stopwatch/index.js";
import { triviaServerModule } from "./trivia/index.js";
import { logoServerModule } from "./logos/index.js";
import { emojiServerModule } from "./emoji/index.js";
import { flagServerModule } from "./flags/index.js";
import { spotServerModule } from "./spot/index.js";
import { higherLowerServerModule } from "./higherlower/index.js";
import { businessServerModule } from "./business/index.js";
import { dotsBoxesServerModule } from "./dotsboxes/index.js";
import { footballServerModule } from "./football/index.js";
import { carromServerModule } from "./carrom/index.js";
import { tennisServerModule } from "./tennis/index.js";
import { towerSiegeServerModule } from "./towersiege/index.js";

/** Registers all server-side game modules. */
export function registerAllServerGames(registry: GameRegistry): void {
  registry.register(imposterServerModule);
  registry.register(wordChainServerModule);
  registry.register(stopwatchServerModule);
  registry.register(triviaServerModule);
  registry.register(logoServerModule);
  registry.register(emojiServerModule);
  registry.register(flagServerModule);
  registry.register(spotServerModule);
  registry.register(higherLowerServerModule);
  registry.register(businessServerModule);
  registry.register(dotsBoxesServerModule);
  registry.register(footballServerModule);
  registry.register(carromServerModule);
  registry.register(tennisServerModule);
  registry.register(towerSiegeServerModule);
}
