import { getIPFromHeader } from "@better-auth/core/utils/ip";
import { describe, expect, it } from "vitest";

import { buildForwardedChain } from "./connection.ts";

const proxy = "::ffff:10.0.0.2";
const cloudflareEdge = "172.64.200.191";
const visitor = "192.0.2.42";

const trustedProxies = ["10.0.0.0/24", "172.64.0.0/13", "162.158.0.0/15", "2606:4700::/32"];

const clientOf = (chain: string | undefined) =>
  chain ? getIPFromHeader(chain, { trustedProxies }) : null;

describe("the forwarded chain handed to Better Auth", () => {
  it("is only the peer when no proxies are configured, whatever the request claims", () => {
    expect(
      buildForwardedChain({
        peer: visitor,
        forwardedFor: "1.2.3.4",
        cloudflareClient: "5.6.7.8",
        behindProxies: false,
      }),
    ).toBe(visitor);
  });

  it("lets Better Auth find the real visitor behind Cloudflare and a reverse proxy", () => {
    const chain = buildForwardedChain({
      peer: proxy,
      forwardedFor: cloudflareEdge,
      cloudflareClient: visitor,
      behindProxies: true,
    });
    expect(clientOf(chain)).toBe(visitor);
  });

  it("leaves a forged Cloudflare header behind the sender's real address", () => {
    const attacker = "203.0.113.9";
    expect(
      buildForwardedChain({
        peer: proxy,
        forwardedFor: attacker,
        cloudflareClient: "198.51.100.1",
        behindProxies: true,
      }),
    ).toBe(`198.51.100.1, ${attacker}, ${proxy}`);
    expect(
      clientOf(
        buildForwardedChain({
          peer: proxy,
          forwardedFor: attacker,
          cloudflareClient: "198.51.100.1",
          behindProxies: true,
        }),
      ),
    ).toBe(attacker);
  });
});
