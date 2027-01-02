import { frontendState } from "./frontend-state.js";
import { noFixedWait } from "./no-fixed-wait.js";
import { noNewEffects } from "./no-new-effects.js";
import { ownFeature } from "./own-feature.js";

export default {
  meta: { name: "local" },
  rules: {
    "frontend-state": frontendState,
    "no-fixed-wait": noFixedWait,
    "no-new-effects": noNewEffects,
    "own-feature": ownFeature,
  },
};
