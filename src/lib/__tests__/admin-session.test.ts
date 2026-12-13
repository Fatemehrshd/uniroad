import { afterEach, describe, expect, it } from "vitest";
import { ADMIN_SESSION_TTL_SECONDS, checkSessionValue, sessionValue } from "../admin/session";

describe("admin session tokens", () => {
  const previousToken = process.env.ADMIN_TOKEN;

  afterEach(() => {
    if (previousToken === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = previousToken;
  });

  it("accepts a signed session before expiry and rejects it after expiry", () => {
    process.env.ADMIN_TOKEN = "test-secret-token";
    const issuedAt = 1_700_000_000_000;
    const cookie = sessionValue("test-secret-token", issuedAt);

    expect(checkSessionValue(cookie, issuedAt + 60_000)).toBe(true);
    expect(
      checkSessionValue(cookie, issuedAt + ADMIN_SESSION_TTL_SECONDS * 1000 + 1000),
    ).toBe(false);
    expect(checkSessionValue("tampered", issuedAt)).toBe(false);
  });
});
