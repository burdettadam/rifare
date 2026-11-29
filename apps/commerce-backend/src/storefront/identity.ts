import { AsyncLocalStorage } from "node:async_hooks";
import { authenticate } from "@medusajs/framework/http";
import type { AuthenticatedMedusaRequest, MedusaRequestHandler, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows";
import { currentCustomer } from "../cart-context/policy";
import { digest, flowLifetime } from "../modules/external-identity/browser";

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
  try {
    if (!context.actor_id) {
      const verified = await verifiedShopIdentity(req);
      if (!verified) return { state: "signed_out" };
      return { state: verified.identity.app_metadata?.customer_id ? "reauthenticate" : "setup_required" };
    }
    await currentCustomer(req);
    return { state: "signed_in" };
  } catch {
    return { state: "signed_out" };
  }
}

async function verifiedShopIdentity(req: AuthenticatedMedusaRequest) {
  const context = req.auth_context;
  if (context?.actor_type !== "customer" || context.auth_provider !== "external-oidc" ||
      !context.auth_identity_id || context.actor_id) return;
  const identity = await req.scope.resolve(Modules.AUTH).retrieveAuthIdentity(context.auth_identity_id, {
    relations: ["provider_identities"],
  });
  if (identity.app_metadata?.user_id) return;
  const providers = identity.provider_identities?.filter(({ provider }) => provider === "external-oidc") ?? [];
  if (providers.length !== 1) return;
  const [provider] = providers;
  const { issuer, subject } = provider.provider_metadata ?? {};
  const email = provider.user_metadata?.email;
  if (!issuer || issuer !== process.env.RIFARE_OIDC_ISSUER || typeof subject !== "string" || !subject ||
      provider.entity_id !== `oidc:${digest(JSON.stringify([issuer, subject]))}` ||
      provider.user_metadata?.email_verified !== true || typeof email !== "string" ||
      !email || email !== context.user_metadata?.email || context.user_metadata?.email_verified !== true) return;
  return { identity, entityId: provider.entity_id, email };
}

export async function setupShopAccount(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const origin = new URL(process.env.RIFARE_WEB_ORIGIN ?? "http://127.0.0.1:9000").origin;
  const body = req.body ?? {};
  if (req.headers.origin !== origin || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).length || Object.keys(req.query ?? {}).length) {
    res.status(403).json({ state: "setup_unavailable" });
    return;
  }
  try {
    const initial = await verifiedShopIdentity(req);
    if (!initial) {
      res.status(401).json({ state: "setup_unavailable" });
      return;
    }
    // The provider uses this same lock when updating its verified email.
    const ready = await req.scope.resolve(Modules.LOCKING).execute(`rifare-identity:${initial.entityId}`, async () => {
      const current = await verifiedShopIdentity(req);
      if (!current || current.entityId !== initial.entityId) return false;
      if (!current.identity.app_metadata?.customer_id) {
        await createCustomerAccountWorkflow(req.scope).run({
          input: { authIdentityId: current.identity.id, customerData: { email: current.email } },
        });
      }
      return true;
    });
    if (!ready) { res.status(401).json({ state: "setup_unavailable" }); return; }
    res.json({ state: "reauthenticate" });
  } catch (error) {
    const duplicate = MedusaError.isMedusaError(error) && error.type === MedusaError.Types.DUPLICATE_ERROR;
    res.status(duplicate ? 409 : 503).json({ state: "setup_unavailable" });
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
