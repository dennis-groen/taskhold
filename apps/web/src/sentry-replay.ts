// Sentry's session replay, the largest part of Sentry: a chunk of its own, which sentry.ts loads
// only for a session sampled for replay
export { replayIntegration } from "@sentry/react";
