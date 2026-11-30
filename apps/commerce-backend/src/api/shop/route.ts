import { randomBytes } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { vehicleDemoProduct } from "../../storefront/vehicle-negotiation";
import { catalogPage } from "../../storefront/catalog";
import { shopSignInEnabled } from "../../storefront/identity";
import { shopCartConfig } from "../../storefront/account-cart";
import { shopAuthorityResolver } from "../../storefront/checkout-authority-config";
import { cartContextConfig } from "../../config/local-commerce";

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store");
  const key = process.env.RIFARE_CATALOG_PUBLISHABLE_KEY;
  if (!key || !/^pk_[a-f0-9]{64}$/.test(key)) {
    res.status(404).end();
    return;
  }
  const nonce = randomBytes(18).toString("base64");
  res.setHeader("Content-Security-Policy", [
    "default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
    "connect-src 'self'", "img-src 'self' https:", `style-src 'nonce-${nonce}'`, `script-src 'nonce-${nonce}'`,
  ].join("; "));
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const review = Boolean(cartContextConfig(process.env));
  const approval = review && Boolean(await shopAuthorityResolver(req.scope));
  res.type("html").send(catalogPage(key, nonce, shopCartConfig(), shopSignInEnabled(), review, approval, Boolean(vehicleDemoProduct())));
}
