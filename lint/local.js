import { frontendState } from "./frontend-state.js";
import { noEffects } from "./no-effects.js";
import { noFixedWait } from "./no-fixed-wait.js";
import { ownFeature } from "./own-feature.js";

export default {
  meta: { name: "local" },
  rules: {
    "frontend-state": frontendState,
    "no-effects": noEffects,
    "no-fixed-wait": noFixedWait,
    "own-feature": ownFeature,
  },
};
