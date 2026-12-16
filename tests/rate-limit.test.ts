import { describe, it, expect, beforeEach } from "vitest";
import { checkRateLimit, clearRateLimitStore } from "@/lib/rate-limit";

describe("Rate Limiter", () => {
  beforeEach(() => {
    clearRateLimitStore();
  });

  it("allows requests within limit and blocks once exceeded", () => {
    expect(checkRateLimit("user:1", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("user:1", 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit("user:1", 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });
});
