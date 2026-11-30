import { createHmac, timingSafeEqual } from "node:crypto";
import { browserBinding, flowLifetime, loginPath } from "./browser";

export const brandedSignInPath = loginPath + "/sign-in";
export const oauthId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const authorizationIdPattern = /^[A-Za-z0-9_-]{32}$/;
const statePattern = /^[A-Za-z0-9_-]{43}$/;
export const brandedKey = () => {
  const key = process.env.RIFARE_SHOP_AUTH_PUBLISHABLE_KEY;
  return key && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key) ? key : undefined;
};

function signature(payload: string, browser: string) {
  const secret = process.env.COOKIE_SECRET;
  if (!secret) throw new Error("Branded sign-in unavailable");
  return createHmac("sha256", secret).update("rifare-shop-sign-in-v1:").update(browser).update(":").update(payload).digest();
}

export async function brandedAuthorization(location: URL, origin: string, browser: string, state: string) {
  const response = await fetch(location, { redirect: "manual", signal: AbortSignal.timeout(8000) });
  const target = new URL(response.headers.get("location") ?? "");
  const id = target.searchParams.get("authorization_id");
  if (response.status !== 302 || target.origin !== origin || target.pathname !== brandedSignInPath ||
      target.hash || target.username || target.password || target.searchParams.size !== 1 || !id || !authorizationIdPattern.test(id)) {
    throw new Error("Branded authorization destination refused");
  }
  const payload = Buffer.from(JSON.stringify({ id, state, expires: Date.now() + flowLifetime * 1000 })).toString("base64url");
  return origin + brandedSignInPath + "?flow=" + payload + "." + signature(payload, browser).toString("base64url");
}

export async function brandedFlow(value: unknown, cookie: unknown) {
  if (typeof value !== "string" || !/^[\w-]{80,230}\.[\w-]{43}$/.test(value)) return;
  const browser = await browserBinding(cookie);
  if (!browser) return;
  const [payload, mac] = value.split(".");
  try {
    if (!timingSafeEqual(signature(payload, browser), Buffer.from(mac, "base64url"))) return;
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (authorizationIdPattern.test(parsed.id) && statePattern.test(parsed.state) &&
        Number.isSafeInteger(parsed.expires) && parsed.expires > Date.now()) return parsed as { id: string; state: string };
  } catch { return; }
}
