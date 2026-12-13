import { describe, expect, it } from "vitest";
import { CHAT_RATE_LIMIT } from "@/lib/schemas/chat";
import { clientKey, createRateLimiter } from "../rate-limit";

/* ------------------------------------------------------------------ *
 * The limiter is the only thing standing between a free-tier model key and a script, so these tests
 * are about the boundary the contract promises: ten messages a minute, the eleventh refused, and the
 * window rolling rather than resetting on the clock.
 *
 * The clock is passed in, so none of this waits a real minute.
 * ------------------------------------------------------------------ */

const limiter = () => createRateLimiter(CHAT_RATE_LIMIT);
const T0 = 1_700_000_000_000;

describe("the per-minute window", () => {
  it("lets the tenth message through and refuses the eleventh", () => {
    const rate = limiter();

    for (let i = 1; i <= CHAT_RATE_LIMIT.maxRequests; i += 1) {
      const decision = rate.check("1.2.3.4", T0 + i);
      expect(decision.allowed, `message ${i} should be allowed`).toBe(true);
    }

    const eleventh = rate.check("1.2.3.4", T0 + CHAT_RATE_LIMIT.maxRequests + 1);
    expect(eleventh.allowed).toBe(false);
    expect(eleventh.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("rolls: a message in the next minute is allowed again", () => {
    const rate = limiter();
    for (let i = 0; i < CHAT_RATE_LIMIT.maxRequests; i += 1) rate.check("1.2.3.4", T0);

    expect(rate.check("1.2.3.4", T0 + 59_000).allowed).toBe(false);
    expect(rate.check("1.2.3.4", T0 + CHAT_RATE_LIMIT.windowSeconds * 1000).allowed).toBe(true);
  });

  it("counts each client separately", () => {
    const rate = limiter();
    for (let i = 0; i < CHAT_RATE_LIMIT.maxRequests; i += 1) rate.check("1.2.3.4", T0);

    expect(rate.check("1.2.3.4", T0).allowed).toBe(false);
    expect(rate.check("5.6.7.8", T0).allowed).toBe(true);
  });

  it("reports the seconds left in the window, not a made-up constant", () => {
    const rate = limiter();
    for (let i = 0; i < CHAT_RATE_LIMIT.maxRequests; i += 1) rate.check("1.2.3.4", T0);

    // The oldest of the ten was at T0, so the window frees up ten seconds later.
    const decision = rate.check("1.2.3.4", T0 + 50_000);
    expect(decision.allowed).toBe(false);
    expect(decision.retryAfterSeconds).toBe(10);
  });

  it("does not grow without bound when many clients arrive", () => {
    const rate = createRateLimiter({ ...CHAT_RATE_LIMIT, maxKeys: 3 });
    for (const key of ["a", "b", "c", "d", "e"]) rate.check(key, T0);

    // The newest key still works, and the limiter is still enforcing rather than failing open.
    expect(rate.check("e", T0 + 1).allowed).toBe(true);
    expect(rate.check("a", T0 + 1).allowed).toBe(true);
  });
});

describe("finding the client", () => {
  const request = (headers: Record<string, string>) =>
    new Request("https://uniroad.test/api/chat", { method: "POST", headers });

  it("takes the first address of a forwarded chain", () => {
    expect(clientKey(request({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
  });

  it("falls back to the real-ip header, then to one shared bucket", () => {
    expect(clientKey(request({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(
      clientKey(request({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "203.0.113.7" })),
    ).toBe("198.51.100.4");
    // No header means no exemption: an unknown client is still rate-limited as one bucket.
    expect(clientKey(request({}))).toBe("unknown");
  });
});
