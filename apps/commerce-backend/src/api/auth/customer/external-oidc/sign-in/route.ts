import { randomBytes } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { brandedFlow, brandedKey, brandedSignInPath as route, oauthId } from "../../../../../modules/external-identity/brand";
import { shopSignInEnabled } from "../../../../../storefront/identity";
import { shopBrand, shopTheme } from "../../../../../storefront/theme";
const callbackPath = "/auth/customer/external-oidc/callback";

function config() {
  const issuer = process.env.RIFARE_OIDC_ISSUER;
  const origin = process.env.RIFARE_WEB_ORIGIN?.replace(/\/$/, "");
  const key = brandedKey();
  const client = process.env.RIFARE_OIDC_CLIENT_ID;
  const callback = origin + callbackPath;
  if (process.env.RIFARE_IDENTITY_PROVIDER !== "supabase" ||
      !shopSignInEnabled() ||
      !issuer || !/^https:\/\/[a-z0-9]+\.supabase\.co\/auth\/v1$/.test(issuer) ||
      !origin?.startsWith("https://") || !key ||
      !client || !oauthId.test(client) || process.env.RIFARE_OIDC_CALLBACK_URL !== callback) return;
  return { issuer, origin, key, client, callback };
}

function privateResponse(res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  privateResponse(res);
  if (!config()) return res.status(404).end();
  const flow = req.query.flow;
  if (Object.keys(req.query).length !== 1 || !await brandedFlow(flow, req.headers.cookie)) {
    return res.redirect(303, "/shop");
  }
  const nonce = randomBytes(18).toString("base64");
  res.setHeader("Content-Security-Policy", `default-src 'none'; img-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);
  res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in | Rifare</title><style nonce="${nonce}">${shopTheme}
body { min-height: 100vh; background: radial-gradient(ellipse at top left, #e2efd8, var(--canvas) 56%); }
main { width: min(100% - 2rem, 29rem); margin: clamp(2rem, 10vh, 6rem) auto; padding: clamp(1.35rem, 4vw, 2.5rem); }
h1 { font-size: clamp(2.35rem, 5vw, 3.25rem); }
form { display: grid; gap: 1rem; margin-top: 1.35rem; }
label { display: grid; gap: .3rem; font-weight: 650; }
input { width: 100%; }
small, .back-link { color: var(--muted); }
.back-link { display: inline-block; margin-top: 1.1rem; }
#error { color: var(--error); }
</style></head><body>
<header class="site-header"><div class="site-header-inner">${shopBrand}</div></header>
<main class="surface"><h1>Sign in to your account</h1>
<form method="post" action="${route}"><label>Email<input name="email" type="email" autocomplete="username" maxlength="254" required></label>
<label>Password<input name="password" type="password" autocomplete="current-password" maxlength="512" required></label>
<small>Continuing shares your email address with Rifare to sign you into the shop.</small>
<button type="submit">Sign in and continue</button><div id="error" role="status" hidden></div></form>
<a class="back-link" href="/shop">Back to shop</a></main><script nonce="${nonce}">
const form = document.querySelector("form");
const error = document.querySelector("#error");
const button = form.querySelector("button");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  button.disabled = true;
  error.hidden = true;
  try {
    const fields = new FormData(form);
    const response = await fetch("${route}", {
      method: "POST", redirect: "error", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({ flow: "${flow}", email: fields.get("email"), password: fields.get("password") }),
    });
    const { redirect } = await response.json();
    if (!response.ok || typeof redirect !== "string" || !redirect.startsWith("${callbackPath}?")) throw new Error();
    location.replace(redirect);
  } catch {
    error.textContent = "Sign-in could not be completed. Check your details or return to the shop and start again.";
    error.hidden = false;
    button.disabled = false;
  } finally {
    form.elements.password.value = "";
  }
});
</script></body></html>`);
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  privateResponse(res);
  const settings = config();
  if (!settings) return res.status(404).end();
  const refuse = () => res.status(400).json({ error: "Sign-in could not be completed." });
  const body = req.body;
  if (req.headers.origin !== settings.origin || Object.keys(req.query).length ||
      !body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 3 ||
      !("flow" in body) ||
      !("email" in body) || typeof body.email !== "string" || body.email.length > 254 || !body.email.includes("@") ||
      !("password" in body) || typeof body.password !== "string" || !body.password || body.password.length > 512) return refuse();

  const authorized = await brandedFlow(body.flow, req.headers.cookie);
  if (!authorized) return refuse();

  try {
    const request = async (path: string, payload?: unknown, token?: string) => {
      const response = await fetch(settings.issuer + path, {
        method: payload === undefined ? "GET" : "POST", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { apikey: settings.key, Origin: settings.origin,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
      if (!response.ok) throw new Error("Identity request failed");
      return response.json();
    };
    const { access_token: token } = await request("/token?grant_type=password", { email: body.email, password: body.password });
    if (typeof token !== "string" || token.length > 10000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return refuse();
    const flow = "/oauth/authorizations/" + authorized.id;
    const details = await request(flow, undefined, token);
    let location = details.redirect_url;
    if (!location) {
      if (details.client?.id !== settings.client || details.redirect_uri !== settings.callback ||
          typeof details.scope !== "string" || details.scope.split(" ").sort().join(" ") !== "email openid") return refuse();
      location = (await request(flow + "/consent", { action: "approve" }, token)).redirect_url;
    }
    if (typeof location !== "string" || !location.startsWith(settings.callback + "?")) return refuse();
    const url = new URL(location);
    if (url.origin !== settings.origin || url.pathname !== callbackPath || url.hash ||
        url.searchParams.getAll("state").length !== 1 || url.searchParams.get("state") !== authorized.state ||
        url.searchParams.getAll("code").length !== 1 || !url.searchParams.get("code")) return refuse();
    return res.json({ redirect: url.pathname + url.search });
  } catch {
    return refuse();
  }
}
