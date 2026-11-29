import { randomBytes } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { catalogPage } from "../../storefront/catalog";
import { shopSignInEnabled } from "../../storefront/identity";

export function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store");
  const key = process.env.RIFARE_CATALOG_PUBLISHABLE_KEY;
  if (!key || !/^pk_[a-f0-9]{64}$/.test(key)) {
    res.status(404).end();
    return;
  }
  const region = process.env.RIFARE_SHOP_CART_REGION_ID;
  const channel = process.env.RIFARE_SHOP_CART_SALES_CHANNEL_ID;
  const cart = region && /^reg_[a-zA-Z0-9]{1,100}$/.test(region) &&
    channel && /^sc_[a-zA-Z0-9]{1,100}$/.test(channel) ? { region, channel } : undefined;
  const nonce = randomBytes(18).toString("base64");
  res.setHeader("Content-Security-Policy", [
    "default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
    "connect-src 'self'", "img-src 'self' https:", `style-src 'nonce-${nonce}'`, `script-src 'nonce-${nonce}'`,
  ].join("; "));
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.type("html").send(catalogPage(key, nonce, cart, shopSignInEnabled()));
}
