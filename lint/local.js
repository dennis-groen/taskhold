// Repo-local oxlint plugin.
import { allowedDirectives } from "./allowed-directives.js";
import { frontendState } from "./frontend-state.js";

export default {
  meta: { name: "local" },
  rules: {
    "allowed-directives": allowedDirectives,
    "frontend-state": frontendState,
  },
};
