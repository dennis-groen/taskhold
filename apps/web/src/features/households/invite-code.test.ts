import { describe, expect, it } from "vitest";

import { extractInviteCode } from "./invite-code.ts";

describe("extractInviteCode", () => {
  it("reads a code however it was typed or pasted", () => {
    expect(extractInviteCode("fqvh-79zk")).toBe("FQVH79ZK");
    expect(extractInviteCode("FQVH 79ZK")).toBe("FQVH79ZK");
    expect(extractInviteCode("https://example.test/join/FQVH-79ZK?x=1")).toBe("FQVH79ZK");
  });

  it("drops characters codes never have and anything past the length", () => {
    expect(extractInviteCode("O0I1-fqvh")).toBe("FQVH");
    expect(extractInviteCode("FQVH79ZKABCD")).toBe("FQVH79ZK");
  });
});
