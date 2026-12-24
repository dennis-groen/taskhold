import { z } from "zod";

export const signOutElsewhereBody = z.object({
  /**
   * The push endpoint of the device that asks, when it gets notifications: the one to leave on.
   * An app from before this was sent leaves it out; its notifications then stop too, until it
   * next opens Notifications or Household, which saves the device again.
   */
  endpoint: z.string().max(1024).optional(),
});
