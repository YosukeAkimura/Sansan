import crypto from "node:crypto";

// HMAC署名付きのステートレスセッショントークン。
// 形式: base64url(JSON payload) + "." + base64url(HMAC-SHA256)
// DBにセッションを持たない分、SESSION_SECRET のローテーションで全セッションが失効する。

export const SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60; // 7日

export interface SessionPayload {
  uid: string;
  exp: number; // UNIX秒
}

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET が設定されていません");
    }
    return "dev-insecure-session-secret";
  }
  return secret;
}

function sign(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(
  uid: string,
  nowMs: number = Date.now(),
  secret: string = getSecret()
): string {
  const payload: SessionPayload = {
    uid,
    exp: Math.floor(nowMs / 1000) + SESSION_MAX_AGE_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifySessionToken(
  token: string,
  nowMs: number = Date.now(),
  secret: string = getSecret()
): SessionPayload | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(encoded, secret);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (typeof payload.uid !== "string" || typeof payload.exp !== "number") {
      return null;
    }
    if (payload.exp * 1000 <= nowMs) return null;
    return payload;
  } catch {
    return null;
  }
}
