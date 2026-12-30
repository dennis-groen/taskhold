import { Hono } from "hono";

import { withClientIp } from "../../lib/connection.ts";
import { auth } from "./auth.ts";

export const authRoutes = new Hono().all("/*", (c) => auth.handler(withClientIp(c)));
