import { AsyncLocalStorage } from "node:async_hooks";
import { authenticate } from "@medusajs/framework/http";
import type { AuthenticatedMedusaRequest, MedusaRequestHandler, MedusaResponse } from "@medusajs/framework/http";
import { currentCustomer } from "../cart-context/policy";
import { flowLifetime } from "../modules/external-identity/browser";

export const shopSignInHeader = "x-rifare-shop-sign-in";
export const shopSignInEnabled = () => process.env.RIFARE_SHOP_CUSTOMER_SIGN_IN === "true" &&
  Boolean(process.env.RIFARE_IDENTITY_PROVIDER) &&
  /^pk_[a-f0-9]{64}$/.test(process.env.RIFARE_CATALOG_PUBLISHABLE_KEY ?? "");

const callbackContext = new AsyncLocalStorage<{ shop: boolean }>();
const compactJwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export function markShopCallback() {
  const context = callbackContext.getStore();
  if (context) context.shop = true;
}

function cookieScope() {
  const secure = new URL(process.env.RIFARE_WEB_ORIGIN ?? "http://127.0.0.1:9000").protocol === "https:";
  return { secure, name: secure ? "__Host-rifare_shop" : "rifare_shop", path: secure ? "/" : "/shop" };
}

async function shopCookie(res: MedusaResponse, value: string, maxAge: number) {
  const { stringifySetCookie } = await import("cookie");
  res.appendHeader("Set-Cookie", stringifySetCookie({
    ...cookieScope(), value, maxAge, httpOnly: true, sameSite: "lax",
  }));
}

export const shopCallback: MedusaRequestHandler = async (_req, res, next) => {
  const { stringifySetCookie } = await import("cookie");
  const context = { shop: false };
  const json = res.json.bind(res);
  // The native callback still validates the OIDC flow and issues its usual JWT.
  // Select the browser response only for a verified, shop-initiated state.
  res.json = (body) => {
    if (!context.shop) return json(body);
    const token = typeof body === "object" && body && "token" in body ? body.token : undefined;
    if (res.statusCode !== 200 || Object.keys(body ?? {}).length !== 1 ||
        typeof token !== "string" || token.length > 3800 || !compactJwt.test(token)) {
      return res.redirect(303, "/shop?sign-in=failed");
    }
    res.appendHeader("Set-Cookie", stringifySetCookie({
      ...cookieScope(), value: token, maxAge: flowLifetime, httpOnly: true, sameSite: "lax",
    }));
    return res.redirect(303, "/shop");
  };
  callbackContext.run(context, next);
};

export const shopAccountAuth: MedusaRequestHandler = async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (!shopSignInEnabled()) { res.status(404).end(); return; }
  const { parseCookie } = await import("cookie");
  const raw = req.headers.cookie ?? "";
  const { name } = cookieScope();
  const names = raw.split(";").map((part) => part.trim().split("=", 1)[0]);
  const token = raw.length <= 16384 && names.filter((part) => part === name).length === 1
    ? parseCookie(raw)[name] : undefined;
  delete (req as Partial<AuthenticatedMedusaRequest>).auth_context;
  delete req.headers.authorization;
  if (token && token.length <= 3800 && compactJwt.test(token)) req.headers.authorization = `Bearer ${token}`;
  await authenticate("customer", ["bearer"], {
    allowUnauthenticated: true, allowUnregistered: true, requireMfa: true,
  })(req, res, next);
};

export async function shopAccountState(req: AuthenticatedMedusaRequest) {
  const context = req.auth_context;
  if (!context || context.auth_provider !== "external-oidc") return { state: "signed_out" };
  if (!context.actor_id) return { state: "setup_required" };
  try {
    await currentCustomer(req);
    return { state: "signed_in" };
  } catch {
    return { state: "signed_out" };
  }
}

export const shopSignOut: MedusaRequestHandler = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!shopSignInEnabled()) { res.status(404).end(); return; }
  const origin = new URL(process.env.RIFARE_WEB_ORIGIN ?? "http://127.0.0.1:9000").origin;
  if (req.headers.origin !== origin) { res.status(403).end(); return; }
  await shopCookie(res, "", 0);
  res.status(204).end();
};
