// Repo-local oxlint plugin.
import { allowedDirectives } from "./allowed-directives.js";

export default {
  meta: { name: "local" },
  rules: {
    "allowed-directives": allowedDirectives,
  },
};
