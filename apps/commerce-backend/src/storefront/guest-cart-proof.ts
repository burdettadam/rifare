import { createHmac, timingSafeEqual } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { cartId } from "../cart-context/policy";

type Scope = { region: string; channel: string };
const lifetime = 86_400;

function cookieOptions() {
  const secure = new URL(process.env.RIFARE_WEB_ORIGIN ?? "http://127.0.0.1:9000").protocol === "https:";
  return { name: secure ? "__Host-rifare_guest_cart" : "rifare_guest_cart", secure, path: "/", httpOnly: true, sameSite: "lax" as const };
}

function sign(id: string, expires: string, scope: Scope) {
  const secret = process.env.COOKIE_SECRET;
  if (!secret || secret.length < 32) throw new Error("Missing guest cart cookie key");
  return createHmac("sha256", secret).update(JSON.stringify(["rifare-guest-cart-v1", scope.region, scope.channel, id, expires])).digest();
}

export async function issueGuestCartProof(res: MedusaResponse, id: string, scope: Scope) {
  const { stringifySetCookie } = await import("cookie");
  const expires = String(Math.floor(Date.now() / 1000) + lifetime);
  const proof = `${cartId(id)}.${expires}.${sign(id, expires, scope).toString("base64url")}`;
  res.appendHeader("Set-Cookie", stringifySetCookie({ ...cookieOptions(), value: proof, maxAge: lifetime }));
}

export async function verifiedGuestCart(req: MedusaRequest, scope: Scope) {
  const { parseCookie } = await import("cookie");
  const { name } = cookieOptions();
  const raw = req.headers.cookie ?? "";
  if (raw.length > 16384 || raw.split(";").filter((part) => part.trim().split("=", 1)[0] === name).length !== 1) return;
  const value = parseCookie(raw)[name];
  const proof = /^((?:cart_)[a-zA-Z0-9]{1,100})\.(\d{10})\.([a-zA-Z0-9_-]{43})$/.exec(value ?? "");
  if (!proof) return;
  const [, id, expires, signature] = proof;
  if (Number(expires) <= Math.floor(Date.now() / 1000)) return;
  const supplied = Buffer.from(signature, "base64url");
  if (supplied.length !== 32 || supplied.toString("base64url") !== signature ||
      !timingSafeEqual(supplied, sign(id, expires, scope))) return;
  return id;
}
