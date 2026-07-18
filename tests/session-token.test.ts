import { describe, expect, it } from "vitest";
import {
  SESSION_MAX_AGE_SEC,
  createSessionToken,
  verifySessionToken,
} from "@/lib/auth/session-token";

const SECRET = "test-secret";

describe("session token", () => {
  it("署名と検証がラウンドトリップする", () => {
    const token = createSessionToken("user-1", Date.now(), SECRET);
    const payload = verifySessionToken(token, Date.now(), SECRET);
    expect(payload?.uid).toBe("user-1");
  });

  it("改ざんされたトークンは無効", () => {
    const token = createSessionToken("user-1", Date.now(), SECRET);
    const [payload, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ uid: "user-2", exp: 9999999999 })).toString(
      "base64url"
    );
    expect(verifySessionToken(`${forged}.${sig}`, Date.now(), SECRET)).toBeNull();
    expect(verifySessionToken(`${payload}.AAAA`, Date.now(), SECRET)).toBeNull();
  });

  it("異なるシークレットでは検証できない", () => {
    const token = createSessionToken("user-1", Date.now(), SECRET);
    expect(verifySessionToken(token, Date.now(), "other-secret")).toBeNull();
  });

  it("有効期限切れは無効", () => {
    const now = Date.now();
    const token = createSessionToken("user-1", now, SECRET);
    const afterExpiry = now + (SESSION_MAX_AGE_SEC + 10) * 1000;
    expect(verifySessionToken(token, afterExpiry, SECRET)).toBeNull();
  });

  it("不正な形式は無効", () => {
    expect(verifySessionToken("garbage", Date.now(), SECRET)).toBeNull();
    expect(verifySessionToken("", Date.now(), SECRET)).toBeNull();
  });
});
