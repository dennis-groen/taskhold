// Repo-local oxlint plugin.
import { allowedDirectives } from "./allowed-directives.js";
import { frontendState } from "./frontend-state.js";
import { noFixedWait } from "./no-fixed-wait.js";

export default {
  meta: { name: "local" },
  rules: {
    "allowed-directives": allowedDirectives,
    "frontend-state": frontendState,
    "no-fixed-wait": noFixedWait,
  },
};
