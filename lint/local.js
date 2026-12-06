// Repo-local oxlint plugin.
import { allowedDirectives } from "./allowed-directives.js";
import { frontendState } from "./frontend-state.js";
import { noHardcodedText } from "./no-hardcoded-text.js";

export default {
  meta: { name: "local" },
  rules: {
    "allowed-directives": allowedDirectives,
    "frontend-state": frontendState,
    "no-hardcoded-text": noHardcodedText,
  },
};
