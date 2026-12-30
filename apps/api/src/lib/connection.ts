import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

import { env } from "../env.ts";

export function socketAddress(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    return undefined;
  }
}

export function forwardedChain(c: Context): string | undefined {
  return buildForwardedChain({
    peer: socketAddress(c),
    forwardedFor: c.req.header("x-forwarded-for"),
    cloudflareClient: c.req.header("cf-connecting-ip"),
    behindProxies: env.TRUSTED_PROXIES.length > 0,
  });
}

export function withClientIp(c: Context): Request {
  const chain = forwardedChain(c);
  if (!chain) return c.req.raw;

  const headers = new Headers(c.req.raw.headers);
  headers.set("x-forwarded-for", chain);
  return new Request(c.req.raw, { headers });
}

export function buildForwardedChain(request: {
  peer: string | undefined;
  forwardedFor: string | undefined;
  cloudflareClient: string | undefined;
  behindProxies: boolean;
}): string | undefined {
  const { peer, forwardedFor, cloudflareClient, behindProxies } = request;
  if (!peer) return undefined;
  if (!behindProxies) return peer;
  return [cloudflareClient, forwardedFor, peer].filter(Boolean).join(", ");
}
