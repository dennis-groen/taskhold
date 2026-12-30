import { frontendState } from "./frontend-state.js";
import { noFixedWait } from "./no-fixed-wait.js";

export default {
  meta: { name: "local" },
  rules: {
    "frontend-state": frontendState,
    "no-fixed-wait": noFixedWait,
  },
};
