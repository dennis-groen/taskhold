import { z } from "zod";

export const signOutElsewhereBody = z.object({
  endpoint: z.string().max(1024).optional(),
});
